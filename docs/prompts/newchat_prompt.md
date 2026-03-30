# System Prompt for New Chat

## Project Context

I am continuing development of an AI-powered customer energy chat assistant built as a work pitch project.

---

## Project Overview

An energy company customer portal where customers can query their electrical meter data via natural language chat.

Built as a learning project using the HuggingFace MCP Servers course.

---

## Tech Stack

- **Backend:** Node.js / TypeScript with Fastify, JWT auth
- **Frontend:** React + TypeScript + Vite + Tailwind CSS
- **AI:** OpenAI GPT-4o-mini (switchable to local Ollama via `.env USE_OPENAI` flag)
- **MCP Servers:** Python, stdio transport
- **Databases:**
  - SQLite (fake InfluxDB: `histlog`, `wave_log`, `pq_log`, `device_latest`, `device_anomaly_summary`, `device_fields`, `meters`)
  - ChromaDB (RAG)
- Python virtual environment in **root folder** (not backend/)

---

## Folder Structure
```
energy-mcp/
├── backend/
│   ├── db/
│   │   ├── readings.db          ← ONLY db file (root readings.db is stale/wrong)
│   │   ├── chroma_db/
│   │   ├── seed_db.py
│   │   ├── seed_pqwave.py
│   │   └── ingest_docs.py
│   ├── src/
│   │   ├── servers/
│   │   │   ├── server_db.py
│   │   │   └── server_rag.py
│   │   ├── logging/
│   │   │   └── logger.ts
│   │   ├── index.ts
│   │   ├── mcpClient.ts
│   │   ├── db.ts
│   └── ...
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── Chat.tsx
│   │   │   ├── Login.tsx
│   │   │   ├── Facility.tsx
│   │   │   ├── Device.tsx
│   │   │   └── Layout.tsx       ← new global layout with sidebar + header
│   │   ├── AuthContext.tsx       ← new React auth context
│   │   ├── api.ts
│   │   └── App.tsx
│   └── package.json
├── venv/                         ← venv is in ROOT, always activate from here
└── .gitignore
```

---

## Database Schema

### `histlog`
- Raw electrical readings — 4 years of data, ~22GB, DO NOT query directly for current values
- Fields: `uid`, `device_id`, `field`, `measurement`, `value`, `timestamp`
- Indexes exist on key fields

### `device_latest` ← NEW
- Pre-computed latest reading per uid/device/field
- Replaces correlated subquery on histlog
- PRIMARY KEY: `(uid, device_id, field)`
- Populated once by `seed_db.py`, no live updates needed for demo

### `device_anomaly_summary` ← NEW
- Pre-computed monthly anomaly counts per device
- Fields: `uid`, `device_id`, `month` (YYYY-MM), `voltage_anomalies`, `pf_anomalies`
- PRIMARY KEY: `(uid, device_id, month)`
- Replaces full histlog scans in `getAnomalyCount`

### `device_fields` ← NEW
- Pre-computed distinct fields per uid/device
- Fixes `get_available_fields` MCP tool timeout on large db
- PRIMARY KEY: `(uid, device_id, field)`

### `meters` ← NEW
- Device/meter reference table — friendly names, serials
- Fields: `uid`, `device_id`, `name`, `serial`, `location`, `install_date`
- PRIMARY KEY: `(uid, device_id)`
- No formal foreign key needed in SQLite (disabled by default)
- Used to display meter names instead of raw device_id in UI and AI responses

### `wave_log`
- Waveform events. NOTE: column is `trigger_time` not `timestamp`, `trigger_type` not `type`

### `pq_log`
- Power quality events

---

## Key db.ts Query Functions

```typescript
// Fast — hits device_latest (3 rows per device)
getLatestReadings(uid, deviceId)

// Fast — hits device_anomaly_summary
getAnomalyCount(uid, deviceId)

// Fast — hits device_latest for last_seen
getFacilityDevices(uid)

// New — joins meters table
getMeterInfo(uid, deviceId): { name, serial, location } | undefined

// Fine as-is
getPQEventCount(uid, deviceId)
getRecentReadings(uid, deviceId, field, hours)   // used for sparklines
getWaveformEvents(uid, deviceId, limit)
```

All functions use `better-sqlite3`. `.get()` returns `unknown` — cast with `as YourType` or `as any`.

---

## MCP Tools (`server_db.py`)

- `query_readings` — query histlog with filters
  - Params: `uid` (required), `field` (required), `device_id` (optional — omit to query all devices), `measurement`, `date_from`, `date_to`, `aggregation`
  - Returns device name from `meters` table (not raw device_id)
  - If `device_id` omitted: queries all devices, returns aggregate
- `get_devices` ← NEW — resolves friendly meter names to device_id
  - AI calls this when user mentions a device by name e.g. "Main Panel"
  - Queries `meters` table
- `get_available_fields` — queries `device_fields` table (NOT histlog — was timing out)
- `get_readings_chart` — matplotlib chart (ImageContent + JSON download URL)
- `get_trigger_events` — waveform events with RMS
- `plot_waveform` — waveform chart
- `analyze_harmonics` — FFT + THD
- `get_pq_events` — PQ events
- `compare_pq_events` — comparison
- `detect_anomalies` — voltage/current/PF issues
- `generate_report` — CSV

---

## Backend API Endpoints

- `POST /auth/login`
- `GET /auth/me`
- `GET /facility` — returns devices with `device_name` from meters table
- `GET /device/:deviceId` — includes `recent_waveforms` (use `trigger_time`, `trigger_type`)
- `GET /device/:deviceId/readings`
- `GET /device/:deviceId/sparkline?field=...&hours=24` ← NEW — feeds sparkline charts
- `POST /chat` — SSE streaming, accepts `{ message, history, context }` ← context is NEW
- `GET /charts/:filename`
- `GET /reports/:filename`

---

## Chat Context Injection (IN PROGRESS)

Context should be passed as a separate param to `/chat`, NOT appended to the user message.

Backend builds system prompt dynamically:
```typescript
let systemPrompt = `You are an energy management assistant...`;
if (context?.page === 'device') {
    systemPrompt += `\nUser is viewing device: ${context.deviceData.name}, ID: ${context.deviceData.device_id}`;
}
if (context?.page === 'facility') {
    systemPrompt += `\nUser is viewing facility with devices: ...`;
}
```

This keeps conversation history clean and context out of message history.

---

## Frontend Architecture

### Auth
- `AuthContext.tsx` — React context with `user`, `login()`, `logout()`
- `useAuth()` hook used by any component needing user info
- Token stored in `localStorage` via `api.ts` (`setToken`, `getToken`, `clearToken`)
- Username/uid also stored in `localStorage`, restored on refresh via `useEffect`

### Routing (`App.tsx`)
- `/login` — no sidebar
- All protected routes wrapped in `ProtectedRoute` → `Layout`
- `Layout` provides sidebar + header to all authenticated pages

### Layout (`Layout.tsx`)
- Left sidebar: nav links, chat history (placeholder), settings bottom
- Top header: welcome username, settings icon, sign out button
- `useAuth()` for username and logout
- Children render in scrollable right panel

### TypeScript Interface Pattern
- Interface field names must match backend JSON keys exactly
- Mismatched names silently return `undefined` at runtime
- Use `?` for optional fields
- `better-sqlite3` `.get()` returns `unknown` — always cast

### Sparklines
- `Sparkline` component: pure SVG, `viewBox="0 0 1060 36"`, `w-full` fills container
- `SparkRow` component: label + sparkline + value in flex row
- Width determined by parent container — put in wide containers not 4-col grid
- Data fetched via `/device/:deviceId/sparkline` endpoint
- Fields mapped: `readings.voltage.an` → `voltage_an` key in sparkData state

---

## Key Architectural Decisions

- MCP tools used **only by AI chat**, never by dashboard
- Dashboard queries SQLite directly via `db.ts`
- Charts: `ImageContent` (base64) + `TextContent` (JSON download URL)
- Token passed as query param for file downloads
- Conversation history limited to last 10 messages
- Lazy matplotlib/numpy imports
- `.env USE_OPENAI` toggles OpenAI vs Ollama
- `.env PYTHON_PATH` ensures correct venv

---

## Fake Users

- **pete** → `uid: u001`, devices: `dev001`, `dev002`
- **john** → `uid: u002`, devices: `dev003`
- **jane** → `uid: u003`, devices: `dev004`

Password: `password123`

---

## Current State

- Fully working chat (streaming + tool calling)
- Chart generation + download working
- Facility dashboard with device names from meters table
- Device page with sparklines on key readings
- Global Layout with sidebar + header
- Auth context replacing prop drilling
- Winston logging
- JWT auth
- CSV reports
- Anomaly detection

---

## Pending / In Progress

- Context injection refactor (system prompt approach — not yet wired up fully)
- `device_fields` table to fix `get_available_fields` timeout
- Re-seed db to populate `device_anomaly_summary` (slow, let it run)
- Chat history in sidebar (currently placeholder data)
- Settings page (button exists, no page yet)

---

## Planned Features

- Multi-agent architecture
- PDF reports
- Predictive insights
- Device comparison
- S3 chart storage
- SSE transport for AWS
- Real InfluxDB integration

---

## Known Issues

- Download link regex occasionally breaks
- First chart slow (matplotlib cold start)
- `wave_log` column mismatch: use `trigger_time` and `trigger_type` (not `timestamp`/`type`)
- Timestamps from Python written as `"YYYY-MM-DD HH:MM:SS"` — use `.replace(' ', 'T')` in JS before passing to `new Date()`

---

## Developer Background

- Developer at energy company, Angular → React/TypeScript transition
- Python 3.10, Windows, GTX 980 4GB VRAM
- Ollama: `qwen2:7b`, `gemma3:12b`
- Company: AWS, InfluxDB, MySQL/SQL Server

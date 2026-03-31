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
  - SQLite (fake InfluxDB: `histlog`, `wave_log`, `pq_log`, `device_latest`, `device_anomaly_summary`, `device_fields`, `devices`)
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
│   │   ├── assets/
│   │   ├── components/
│   │   │   ├── Chat.tsx              ← full page chat, no props (uses useAuth + useChat)
│   │   │   ├── ChatHistory.tsx       ← chat history component
│   │   │   ├── ChatMessages.tsx      ← shared message UI (compact prop for overlay)
│   │   │   ├── ChatWindow.tsx        ← collapsible overlay, accepts context prop
│   │   │   ├── Device.tsx
│   │   │   ├── Facility.tsx
│   │   │   ├── Layout.tsx            ← global layout: sidebar + header
│   │   │   ├── Login.tsx
│   │   │   ├── Settings.tsx          ← settings page (localStorage only)
│   │   │   └── SidebarNavLink.tsx    ← wraps NavLink
│   │   ├── hooks/
│   │   │   ├── useChat.ts            ← shared hook: messages, input, loading, handleSend
│   │   │   └── useChatHistory.ts     ← chat history hook
│   │   ├── utilities/
│   │   │   ├── DeviceData.tsx        ← shared device interfaces/types
│   │   │   └── SparkUtils.ts         ← sparkline utilities
│   │   ├── api.ts
│   │   ├── App.css
│   │   ├── App.tsx
│   │   ├── AuthContext.tsx           ← React auth context
│   │   ├── index.css
│   │   └── main.tsx
│   └── package.json
├── venv/                             ← venv is in ROOT, always activate from here
└── .gitignore
```

---

## Database Schema

### `histlog`
- Raw electrical readings — 4 years of data, ~22GB, DO NOT query directly for current values
- Fields: `uid`, `device_id`, `field`, `measurement`, `value`, `timestamp`
- Indexes exist on key fields

### `device_latest`
- Pre-computed latest reading per uid/device/field
- Replaces correlated subquery on histlog
- PRIMARY KEY: `(uid, device_id, field)`
- Populated once by `seed_db.py`

### `device_anomaly_summary`
- Pre-computed monthly anomaly counts per device
- Fields: `uid`, `device_id`, `month` (YYYY-MM), `voltage_anomalies`, `pf_anomalies`
- PRIMARY KEY: `(uid, device_id, month)`
- Replaces full histlog scans in `getAnomalyCount`

### `device_fields`
- Pre-computed distinct fields per uid/device
- Fixes `get_available_fields` MCP tool timeout
- PRIMARY KEY: `(uid, device_id, field)`
- Populated from `fields` dict in `seed_db.py` — NOT from histlog scan

### `devices` (was `meters`)
- Device/meter reference table — friendly names, serials
- Fields: `uid`, `device_id`, `name`, `serial`, `location`, `install_date`
- PRIMARY KEY: `(uid, device_id)`
- Seeded via loop using `device_ids` dict — names auto-incremented `dev_01`...`dev_n`, serials `00000001`...`0000000n`
- No formal foreign key needed in SQLite (disabled by default)

### `wave_log`
- Waveform events
- NOTE: column is `trigger_time` not `timestamp`, `trigger_type` not `type`

### `pq_log`
- Power quality events

---

## Key db.ts Query Functions

```typescript
// Fast — hits device_latest
getLatestReadings(uid, deviceId)

// Fast — hits device_anomaly_summary
getAnomalyCount(uid, deviceId)

// Fast — hits device_latest for last_seen
getFacilityDevices(uid)

// Joins devices table for friendly name
getMeterInfo(uid, deviceId): { name, serial, location } | undefined

// Fine as-is
getPQEventCount(uid, deviceId)
getRecentReadings(uid, deviceId, field, hours)  // sparklines
getWaveformEvents(uid, deviceId, limit)
```

All use `better-sqlite3`. `.get()` returns `unknown` — cast with `as YourType` or `as any`.

---

## MCP Tools (`server_db.py`)

- `query_readings` — query histlog with filters
  - Params: `uid` (required), `field` (required), `device_id` (optional), `measurement`, `date_from`, `date_to`, `aggregation`
  - Returns device name from `devices` table (not raw device_id)
  - If `device_id` omitted: queries all devices
- `get_devices` — resolves friendly meter names to device_id, queries `devices` table
- `get_available_fields` — queries `device_fields` table (NOT histlog)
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
- `GET /facility` — returns devices with `device_name` from devices table
- `GET /device/:deviceId` — includes `recent_waveforms` (use `trigger_time`, `trigger_type`)
- `GET /device/:deviceId/readings`
- `GET /device/:deviceId/sparkline?field=...&hours=24`
- `POST /chat` — SSE streaming, accepts `{ message, history, context }`
- `GET /charts/:filename`
- `GET /reports/:filename`

---

## Chat Architecture

### Shared Code
- `useChat.ts` — custom hook containing all chat logic: state (`messages`, `input`, `loading`), `handleSend`, context passing
- `ChatMessages.tsx` — shared message bubble UI, `compact` prop toggles overlay vs full page styles
- `ChatContext` type defined in `useChat.ts` using discriminated union:

### Context Injection
- Context passed as separate param to `/chat` endpoint — NOT appended to user message
- Backend (`mcpClient.ts`) builds system prompt dynamically per request:
  - Facility page: includes all device names + IDs so AI can resolve names without tool call
  - Device page: tells AI which device is active, always use that `device_id`
- Discriminated union means check `context.page === 'facility'` not `context.facilityData`

### Chat.tsx
- Full page, no props — gets user from `useAuth()`, chat from `useChat()`

### ChatWindow.tsx
- Collapsible overlay, accepts `context` prop
- Passes context to `useChat(context)`

---

## Frontend Architecture

### Auth (`AuthContext.tsx`)
- `AuthProvider` wraps entire app in `App.tsx`
- `useAuth()` returns `{ user, login, logout }`
- `login(token, username, uid)` — stores all three in localStorage
- `logout()` — clears token + username + uid, navigate to `/login`
- Token management stays in `api.ts` (`setToken`, `getToken`, `clearToken`)

### Routing (`App.tsx`)
- `/login` — no sidebar
- All protected routes: `ProtectedRoute` → `Layout` → page component
- Routes: `/facility`, `/device/:deviceId`, `/chat`, `/settings`

### Layout (`Layout.tsx`)
- Left sidebar: nav links, chat history (placeholder), settings + logout at bottom
- Top header: `Welcome, {user.username}`, settings icon, sign out
- Uses `useAuth()` — no props needed

### Settings (`Settings.tsx`)
- Sections: User Profile, Notifications (toggles), AI Model selector, Account/logout
- Theme section removed — not feasible to retrofit Tailwind hardcoded colors
- Persisted to `localStorage` via `saveSettings()` / `loadSettings()` in `api.ts`
- AI model preference stored but not yet wired to backend `.env` toggle

### TypeScript Patterns
- Interface field names must match backend JSON keys exactly — mismatches silently return `undefined`
- Use `?` for optional fields
- `better-sqlite3` `.get()` returns `unknown` — always cast
- Discriminated unions preferred over optional nested objects for context types

### Sparklines
- `Sparkline` component: pure SVG, `viewBox="0 0 1060 36"`, `w-full` fills container
- `SparkRow`: label + sparkline + value in flex row
- Width set by parent — use wide containers, NOT 4-col grid (makes lines short)
- `loading` prop on `Sparkline` shows blank div instead of "No data" while fetching
- Data fetched via `/device/:deviceId/sparkline`
- Field key mapping: `readings.voltage.an` → `voltage_an`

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
- Theme switching not implemented — requires CSS variables from day one

---

## Seed Data (`seed_db.py`)

- `uids`: `["u001", "u002", "u003", "u004"]`
- `device_ids`: dict of uid → list of UUID device_ids (20 devices total)
- `fields`: dict of field_name → (min, max) value range
- `devices` table seeded via loop — counter increments globally across all uids
- `device_fields` seeded from `fields.keys()` — fast, no histlog scan
- `device_anomaly_summary` seeded via SQL aggregation — slow one-time run
- `device_latest` seeded via window function or subquery — slow one-time run
- Always run from `backend/db/` or adjust DB_PATH accordingly

---

## Known Issues / Gotchas

- `wave_log` columns: use `trigger_time` and `trigger_type` (not `timestamp`/`type`)
- Python timestamps written as `"YYYY-MM-DD HH:MM:SS"` — use `.replace(' ', 'T')` before `new Date()` in JS
- Download link regex occasionally breaks
- First chart slow (matplotlib cold start)
- Root `readings.db` is stale — backend always uses `backend/db/readings.db`
- venv is in root, not backend/ — doc previously said `cd backend` before activate which is wrong

---

## Pending / Next Steps

- Test context injection end to end (code is in place, needs verification)
- Wire AI model setting from Settings page to backend `.env` toggle
- Chat history in sidebar (currently hardcoded placeholder)
- Re-seed db if `device_anomaly_summary` or `device_latest` are empty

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

## Developer Background

- Developer at energy company, Angular → React/TypeScript transition
- Python 3.10, Windows, GTX 980 4GB VRAM
- Ollama: `qwen2:7b`, `gemma3:12b`
- Company: AWS, InfluxDB, MySQL/SQL Server

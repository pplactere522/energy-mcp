# System Prompt for New Chat

## Project Context

I am continuing development of an AI-powered customer energy chat assistant built as a work pitch project.

---

## Project Overview

An energy company customer portal where customers can query their electrical meter data via natural language chat.

Built as a learning project using the HuggingFace MCP Servers course.

---

## Tech Stack

- **Backend:** Node.js / TypeScript with Fastify, JWT auth, bcryptjs, nodemailer, node-cron, twilio
- **Frontend:** React + TypeScript + Vite + Tailwind CSS, recharts
- **AI:** OpenAI GPT-4o-mini (switchable to local Ollama via `.env USE_OPENAI` flag)
- **MCP Servers:** Python, stdio transport
- **Databases:**
  - SQLite (fake InfluxDB: `histlog`, `wave_log`, `pq_log`, `device_latest`, `device_anomaly_summary`, `device_fields`, `devices`, `users`, `digest_subscriptions`, `alerts`, `scheduled_reports`)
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
│   │   ├── seed_users.py        ← seeds users table with bcrypt hashed passwords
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
│   │   ├── emailClient.ts       ← nodemailer Gmail SMTP client
│   │   ├── smsClient.ts         ← Twilio SMS client (not yet wired to a feature)
│   │   └── digestService.ts     ← generates HTML digest email
│   └── ...
├── frontend/
│   ├── src/
│   │   ├── assets/
│   │   ├── components/
│   │   │   ├── Chat.tsx
│   │   │   ├── ChatHistory.tsx
│   │   │   ├── ChatMessages.tsx
│   │   │   ├── ChatWindow.tsx
│   │   │   ├── Compare.tsx          ← device comparison page (/compare)
│   │   │   ├── Device.tsx
│   │   │   ├── Facility.tsx
│   │   │   ├── Health.tsx           ← device health scores page (/health)
│   │   │   ├── HealthBadge.tsx      ← reusable score badge component
│   │   │   ├── Layout.tsx
│   │   │   ├── Login.tsx
│   │   │   ├── Register.tsx         ← registration page (/register)
│   │   │   ├── Scheduler.tsx        ← alerts + scheduled reports (/scheduler)
│   │   │   ├── Settings.tsx
│   │   │   ├── SidebarNavLink.tsx
│   │   │   ├── SidebarNavGroup.tsx  ← collapsible sidebar group with sub-items
│   │   │   └── WhatIf.tsx           ← what-if cost analysis (/whatif)
│   │   ├── hooks/
│   │   │   ├── useChat.ts
│   │   │   └── useChatHistory.ts
│   │   ├── utilities/
│   │   │   ├── DeviceData.tsx
│   │   │   └── SparkUtils.ts
│   │   ├── api.ts
│   │   ├── App.css
│   │   ├── App.tsx
│   │   ├── AuthContext.tsx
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

### `device_anomaly_summary`
- Pre-computed monthly anomaly counts per device
- Fields: `uid`, `device_id`, `month` (YYYY-MM), `voltage_anomalies`, `pf_anomalies`
- PRIMARY KEY: `(uid, device_id, month)`

### `device_fields`
- Pre-computed distinct fields per uid/device
- PRIMARY KEY: `(uid, device_id, field)`

### `devices` (was `meters`)
- Fields: `uid`, `device_id`, `name`, `serial`, `location`, `install_date`
- PRIMARY KEY: `(uid, device_id)`
- Seeded via loop — names auto-incremented `dev_01`...`dev_n`

### `users`
- Fields: `id`, `uid`, `username`, `email`, `password_hash`, `role` (admin/customer), `created_at`
- Seeded via `seed_users.py` with bcrypt hashed passwords
- Existing users: pete (admin/u001), tania (u002), sophia (u003), gabriella (u004)
- New users get UUID uid via `randomUUID()` from Node crypto

### `digest_subscriptions`
- Fields: `id`, `uid`, `email`, `frequency` (daily/weekly), `day_of_week`, `send_time`, `active`
- UNIQUE on `uid` — one subscription per user
- Configured in Settings page

### `alerts`
- Fields: `id`, `uid`, `device_id`, `alert_type` (peak_demand/predicted_demand/pq/waveform/wages), `threshold`, `email`, `active`
- Managed on Scheduler page
- Cron job checks every minute, sends email via nodemailer when triggered

### `scheduled_reports`
- Fields: `id`, `uid`, `report_type` (jsreport/billing/csuite), `frequency`, `day_of_week`, `send_time`, `email`, `active`
- Managed on Scheduler page
- Cron job sends generated report on schedule

### `wave_log`
- Waveform events
- NOTE: column is `trigger_time` not `timestamp`, `trigger_type` not `type`

### `pq_log`
- Power quality events

---

## Key db.ts Query Functions

```typescript
getLatestReadings(uid, deviceId)           // hits device_latest
getAnomalyCount(uid, deviceId)             // hits device_anomaly_summary
getFacilityDevices(uid)                    // joins devices table for device_name
getMeterInfo(uid, deviceId)                // returns MeterInfo { name, serial, location }
getPQEventCount(uid, deviceId)
getRecentReadings(uid, deviceId, field, hours)
getWaveformEvents(uid, deviceId, limit)
getCompareReadings(uid, deviceIds, field, hours)
getFacilitySummaryData(uid)                // for AI summary card
getAnomalyTrends(uid)                      // 90-day trends for predictive insights
getDeviceHealthData(uid)                   // for AI health scores
getDeviceWattReadings(uid)                 // avg watts per device for cost estimator
getUserByUsername(username)
getUserByUid(uid)
createUser(uid, username, email, passwordHash, role)
getDigestSubscription(uid)
getAllActiveSubscriptions()
upsertDigestSubscription(uid, email, frequency, dayOfWeek, sendTime)
deleteDigestSubscription(uid)
getAlerts(uid)
getAllActiveAlerts()
createAlert(uid, deviceId, alertType, threshold, email)
deleteAlert(uid, id)
getScheduledReports(uid)
getAllActiveScheduledReports()
createScheduledReport(uid, reportType, frequency, dayOfWeek, sendTime, email)
deleteScheduledReport(uid, id)
```

All use `better-sqlite3`. `.get()` returns `unknown` — cast with `as YourType` or `as any`.

---

## MCP Tools (`server_db.py`)

- `query_readings` — query histlog with filters (uid, field, device_id, measurement, date_from, date_to, aggregation)
- `get_devices` — resolves friendly meter names to device_id, queries `devices` table (NOT `meters`)
- `get_available_fields` — queries `device_fields` table (NOT histlog)
- `get_readings_chart` — matplotlib chart (ImageContent + JSON download URL)
- `get_trigger_events` — waveform events with RMS
- `plot_waveform` — waveform chart
- `analyze_harmonics` — FFT + THD
- `get_pq_events` — PQ events
- `compare_pq_events` — comparison
- `detect_anomalies` — voltage/current/PF issues
- `generate_report` — CSV
- `compare_devices` — multi-device comparison chart; always call `get_devices` first to resolve names to device_ids

---

## Backend API Endpoints

- `POST /auth/login`
- `GET /auth/me`
- `POST /auth/register`
- `GET /facility` — returns devices with `device_name` from devices table
- `GET /device/:deviceId` — includes `recent_waveforms` (use `trigger_time`, `trigger_type`)
- `GET /device/:deviceId/readings`
- `GET /device/:deviceId/sparkline?field=...&hours=24`
- `GET /compare?devices=id1,id2&field=...&hours=24`
- `GET /facility/summary` — AI summary card (GPT narrative)
- `GET /facility/insights` — AI predictive insights (GPT narrative)
- `GET /facility/health` — AI device health scores (GPT JSON array)
- `GET /whatif/cost?reduction=10&hours=720&rate=0.12`
- `POST /chat` — SSE streaming, accepts `{ message, history, context }`
- `GET /charts/:filename`
- `GET /reports/:filename`
- `GET /digest/subscription`
- `POST /digest/subscribe`
- `DELETE /digest/unsubscribe`
- `GET /alerts`
- `POST /alerts`
- `DELETE /alerts/:id`
- `GET /scheduled-reports`
- `POST /scheduled-reports`
- `DELETE /scheduled-reports/:id`

---

## Chat Architecture

### Shared Code
- `useChat.ts` — custom hook: state (`messages`, `input`, `loading`), `handleSend`, context passing
- `ChatMessages.tsx` — shared message bubble UI, `compact` prop toggles overlay vs full page styles
- `ChatContext` type defined in `useChat.ts` using discriminated union

### Context Injection
- Context passed as separate param to `/chat` endpoint — NOT appended to user message
- Backend (`mcpClient.ts`) builds system prompt dynamically per request
- Facility page: includes all device names + IDs
- Device page: tells AI which device is active
- Discriminated union: check `context.page === 'facility'` not `context.facilityData`

### Chat.tsx
- Full page, no props — gets user from `useAuth()`, chat from `useChat()`

### ChatWindow.tsx
- Collapsible overlay, accepts `context` prop

---

## Frontend Architecture

### Auth (`AuthContext.tsx`)
- `useAuth()` returns `{ user, login, logout }`
- `login(token, username, uid)` — stores in localStorage
- Token management in `api.ts` (`setToken`, `getToken`, `clearToken`)

### Routing (`App.tsx`)
- `/login`, `/register` — no sidebar
- All protected routes: `ProtectedRoute` → `Layout` → page component
- Routes: `/facility`, `/device/:deviceId`, `/chat`, `/settings`, `/compare`, `/health`, `/whatif`, `/scheduler`

### Layout (`Layout.tsx`)
- Left sidebar with `SidebarNavLink` and `SidebarNavGroup` (collapsible with sub-items)
- Top header: `Welcome, {user.username}`
- Uses `useAuth()` — no props needed

### Settings (`Settings.tsx`)
- Sections: User Profile, Notifications, AI Model selector, Email Digest subscription, Account/logout
- Persisted to `localStorage`
- Theme switching implemented

### Sidebar Navigation
- Uses `SidebarNavGroup` for collapsible groups with sub-items (e.g. Reports group, History group)

### Facility Page AI Cards
- AI Summary Card — manual refresh, calls `/facility/summary`
- Predictive Insights Card — manual refresh, calls `/facility/insights`
- Device Health Scores Card — manual refresh, calls `/facility/health`

### TypeScript Patterns
- Interface field names must match backend JSON keys exactly
- `better-sqlite3` `.get()` returns `unknown` — always cast
- Discriminated unions for context types

### Sparklines
- Pure SVG, `viewBox="0 0 1060 36"`, `w-full` fills container
- Width set by parent — use wide containers, NOT 4-col grid

---

## Key Architectural Decisions

- MCP tools used **only by AI chat**, never by dashboard
- Dashboard queries SQLite directly via `db.ts`
- Charts: `ImageContent` (base64) + `TextContent` (JSON download URL)
- Token passed as query param for file downloads
- Conversation history limited to last 10 messages
- Lazy matplotlib/numpy imports in Python
- `.env USE_OPENAI` toggles OpenAI vs Ollama
- `.env PYTHON_PATH` ensures correct venv
- Cron jobs run in `index.ts`: digest sender, alert checker, scheduled report sender
- Email via nodemailer (Gmail SMTP) — credentials in `.env` as `GMAIL_USER`, `GMAIL_APP_PASSWORD`
- SMS via Twilio — credentials in `.env` as `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER` (not yet wired to a feature)
- Health scores: all devices currently score 1/10 due to high seeded anomaly counts — known issue, cosmetic for now

---

## Startup Sequence (`index.ts`)

```typescript
initUsersTable();
initDigestTable();
initAlertTables();
await seedUsers();  // no-op if already seeded
```

---

## Seed Data

- `uids`: `["u001", "u002", "u003", "u004"]`
- `device_ids`: dict of uid → list of UUID device_ids (20 devices total)
- `fields`: dict of field_name → (min, max) value range
- `device_fields` seeded from `fields.keys()` — fast, no histlog scan
- Always run seed scripts from root with venv active

---

## Known Issues / Gotchas

- `wave_log` columns: use `trigger_time` and `trigger_type` (not `timestamp`/`type`)
- Python timestamps written as `"YYYY-MM-DD HH:MM:SS"` — use `.replace(' ', 'T')` before `new Date()` in JS
- Root `readings.db` is stale — backend always uses `backend/db/readings.db`
- venv is in root, not backend/
- `process_get_devices` in `server_db.py` may still reference `meters` table — should be `devices`
- New registered users get a UUID uid and will have no devices (device assignment is a future admin feature)
- Health scores all show 1/10 due to high seeded anomaly data — known, not a bug

---

## Feature Queue

1. Anomaly explanation — AI explains what likely caused a detected anomaly
2. Comparative benchmarking — "is my voltage normal compared to typical facilities?"
3. AI-generated alerts
4. Multi-agent architecture
5. Natural language report scheduling
6. PDF reports
7. Chat export
8. Chat sessions
9. Voice input
10. Scheduled digest (SMS via Twilio — delivery method TBD)
11. Expand RAG knowledge base (real company docs)
12. Admin view — manage users and device assignments
13. Role based access control
14. "How it works" explainer modal
15. Device detail history tab
16. Energy cost estimator (deferred)
17. Anomaly timeline (deferred)
18. MCP tool for what-if analysis

---

## Developer Background

- Developer at energy company, Angular → React/TypeScript transition
- Python 3.10, Windows, GTX 980 4GB VRAM
- Ollama: `qwen2:7b`, `gemma3:12b`
- Company: AWS, InfluxDB, MySQL/SQL Server
- OpenAI account used selectively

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
- **Frontend:** React + TypeScript + Vite + Tailwind CSS (built independently)  
- **AI:** OpenAI GPT-4o-mini (switchable to local Ollama via `.env USE_OPENAI` flag)  
- **MCP Servers:** Python, stdio transport  
- **Databases:**
  - SQLite (fake InfluxDB: `histlog`, `wave_log`, `pq_log`)
  - ChromaDB (RAG)
- Python virtual environment for dependencies

---

## Folder Structure
```mermaid
energy-mcp/
├── backend/
│ ├── db/
│ │ ├── readings.db
│ │ ├── chroma_db/
│ │ ├── seed_db.py
│ │ ├── seed_pqwave.py
│ │ └── ingest_docs.py
│ ├── src/
│ │ ├── servers/
│ │ │ ├── server_db.py
│ │ │ └── server_rag.py
│ │ ├── index.ts
│ │ ├── mcpClient.ts
│ │ ├── db.ts
│ │ └── logger.ts
│ ├── .env
│ ├── package.json
│ └── tsconfig.json
├── frontend/
│ ├── src/
│ │ ├── components/
│ │ │ ├── Chat.tsx
│ │ │ └── Login.tsx
│ │ ├── api.ts
│ │ └── App.tsx
│ └── package.json
```

---

## Database Schema

### `histlog`
- Electrical readings  
- Fields: `uid`, `device_id`, `field`, `measurement`, `value`, `timestamp`

### `wave_log`
- Waveform events with raw samples  
- Fields: `van`, `vbn`, `vcn`, `ia`, `ib`, `ic` (JSON arrays)

### `pq_log`
- Power quality events  
- Fields: `exception_type`, `duration`, `exception_percent`, `pq_threshold`

---

## MCP Tools (`server_db.py`)

- `query_readings` — query histlog with filters
- `get_available_fields` — list valid fields
- `get_readings_chart` — matplotlib chart (ImageContent + JSON download URL)
- `get_trigger_events` — waveform events with RMS
- `plot_waveform` — waveform chart (voltage + current)
- `analyze_harmonics` — FFT + THD + harmonic chart
- `get_pq_events` — list PQ events
- `compare_pq_events` — side-by-side comparison
- `detect_anomalies` — voltage/current/power factor issues
- `generate_report` — CSV report with summaries + anomalies

---

## Backend API Endpoints

- `POST /auth/login` — JWT auth (fake users)
- `GET /auth/me`
- `GET /facility`
- `GET /device/:deviceId`
- `GET /device/:deviceId/readings`
- `POST /chat` — SSE streaming
- `GET /charts/:filename` — download chart
- `GET /charts/:filename/view` — inline view
- `GET /reports/:filename` — CSV download

---

## Key Architectural Decisions

- MCP tools are used **only by AI chat**
- Dashboard queries SQLite directly via `db.ts`
- Charts return:
  - `ImageContent` (base64)
  - `TextContent` (JSON with `download_url`)
- Token passed via query param for downloads
- Conversation history limited to last 10 messages
- Lazy imports for matplotlib/numpy
- Disabled matplotlib font logging
- `.env USE_OPENAI` toggles OpenAI vs Ollama
- `.env PYTHON_PATH` ensures correct venv execution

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
- Facility dashboard built (React)
- Chat integrated as collapsible UI
- Winston logging (`console` + `chat.log`)
- JWT authentication implemented
- CSV report generation working
- Anomaly detection working

---

## Planned Features

- Multi-agent architecture (orchestrator + specialists)
- PDF report generation
- Predictive insights
- Device comparison
- S3 chart storage
- SSE transport for AWS production
- Real InfluxDB integration

---

## Known Issues

- Download link regex occasionally breaks
- First chart generation slow (matplotlib cold start)

---

## Developer Background

- Developer at an energy company
- Stack: Angular → transitioning to TypeScript/React
- Python 3.10, Windows environment
- GPU: GTX 980 (4GB VRAM)
- Ollama installed:
  - `qwen2:7b`
  - `gemma3:12b` (no tool calling support)
- Company infrastructure on AWS
- Real systems:
  - InfluxDB (meter readings)
  - MySQL (customer/config data)

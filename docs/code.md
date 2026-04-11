# Code Documentation

## Project Overview

This project is a customer-facing energy assistant chatbot. Customers can ask natural language questions about their electrical readings and company documentation. The AI figures out what data to fetch, queries the appropriate database, and responds in plain English.

---

## Architecture

```
Customer Chat (client.py or app.py)
            ↕
         AI Model (Ollama/qwen2:7b)
        ↕               ↕
Energy MCP Server    RAG MCP Server
(server.py)          (rag_server.py)
        ↕               ↕
   SQLite DB         Chroma Vector DB
   (readings.db)     (chroma_db/)
```

The AI model has zero knowledge of the databases. It only knows what tools are available and their descriptions. It decides which tool to call based on the customer's question, fills in the parameters, and the MCP servers handle all database logic.

---

## File Reference

### `server.py` — Energy MCP Server

Exposes electrical readings data from SQLite to the AI model via MCP tools.

**Tools exposed:**

`query_readings` — queries the readings database for a customer.

| Parameter | Type | Required | Description |
|---|---|---|---|
| customer_id | string | yes | Customer ID e.g. `cust_001` |
| measurement | string | yes | Type: `voltage`, `current`, `power` |
| date_from | string | no | Start date `YYYY-MM-DD` or `YYYY-MM-DD HH:MM:SS` |
| date_to | string | no | End date `YYYY-MM-DD` or `YYYY-MM-DD HH:MM:SS` |
| aggregation | string | no | `max`, `min`, `avg`, `sum` (default: `max`) |

Date padding: if only a date is provided (no time), `date_from` is padded to `00:00:00` and `date_to` to `23:59:59` so full day queries work correctly.

---

### `rag_server.py` — RAG MCP Server

Exposes company documentation search to the AI model via MCP tools. Uses Chroma vector database and sentence embeddings to find relevant content.

**Tools exposed:**

`search_docs` — searches ingested company documentation.

| Parameter | Type | Required | Description |
|---|---|---|---|
| query | string | yes | Natural language search query |
| num_results | integer | no | Number of results to return (default: 3) |

---

### `mcp_client.py` — Shared Client Logic

Contains all shared logic used by both `client.py` and `app.py`. Centralising this means changes to the model, system prompt, or tool routing only need to be made in one place.

**Class: `EnergyMCPClient`**

`initialize()` — connects to both MCP servers, discovers their tools, and builds the combined tools list passed to the AI model.

`chat(message, history)` — sends a message to the AI model with the full conversation history. Handles the tool calling loop: if the model decides to call a tool, the method executes it against the correct MCP server and feeds the result back to the model until a final text response is returned.

`_build_tools(tools_result)` — converts MCP tool definitions into the OpenAI function calling format.

**Tool routing:**
```python
if tool_name == "query_readings":
    # routed to energy_session (server.py)
elif tool_name == "search_docs":
    # routed to rag_session (rag_server.py)
```

**System prompt** — defined as `SYSTEM_PROMPT` constant. Sets the assistant's persona, today's date, available data range, and instructions on when to use each tool.

---

### `client.py` — Terminal Interface

Thin wrapper around `EnergyMCPClient`. Runs an interactive terminal chat loop. Maintains conversation history across messages so the model remembers context.

---

### `app.py` — Gradio UI Interface

Thin wrapper around `EnergyMCPClient`. Launches a web-based chat interface at `http://localhost:7860`. Includes example questions the user can click to get started.

---

### `seed_db.py` — Database Seeder

Creates and populates `readings.db` with fake electrical readings. Generates readings every 15 minutes for 90 days (January 1 to March 31, 2026) for 3 customers across 3 measurement types.

Run once: `python seed_db.py`

Re-running drops and recreates the table so data is always clean.

**Data generated:**

| Customer | Measurements | Date Range | Interval |
|---|---|---|---|
| cust_001, cust_002, cust_003 | voltage (118-245), current (5-20), power (1-10) | 2026-01-01 to 2026-03-31 | 15 minutes |

---

### `ingest_docs.py` — Document Ingestion

Reads documents from the `docs/` folder, splits them into chunks, converts them to vector embeddings, and stores them in Chroma. Supports PDF, DOCX, and TXT files.

Run once per new document: `python ingest_docs.py`

Already ingested files are skipped automatically.

**Process:**
1. Read file content based on type
2. Split into 500 character chunks with 50 character overlap
3. Generate embedding using `all-MiniLM-L6-v2` model
4. Store chunk, embedding, and source filename in Chroma

---

## Database Schema

### `readings.db` (SQLite)

```
readings
├── id           INTEGER  PRIMARY KEY AUTOINCREMENT
├── customer_id  TEXT     e.g. "cust_001"
├── measurement  TEXT     e.g. "voltage"
├── value        REAL     e.g. 243.4
└── timestamp    TEXT     e.g. "2026-01-15 08:30:00"
```

### `chroma_db/` (Chroma Vector Database)

Collection name: `docs`

Each entry contains:
- `id` — filename + chunk index e.g. `manual1.pdf_chunk_0`
- `embedding` — vector representation of the chunk
- `document` — raw text of the chunk
- `metadata` — source filename and chunk index

---

## Key Concepts

**Why MCP?** The AI model has no direct access to databases. MCP provides a standardised way to give the model tools it can call to fetch data. The model decides when and how to use tools based on their descriptions.

**Why two servers?** The energy readings server and the RAG server serve different purposes, use different databases, and could be deployed and maintained independently. Keeping them separate follows the single responsibility principle.

**Why stdio transport?** For local development, stdio is the simplest transport — servers run as subprocesses with no ports or networking required. For production on AWS, this would change to SSE transport over HTTP with servers running as permanent services.

**Why is the AI model in the client, not the server?** MCP servers contain no AI. They are plain Python scripts that execute database queries and return data. Only the client talks to the AI model.


### Misc

- Cool gear drawing
``` html
<div className="flex items-center gap-3">
    <button 
        onClick={() => navigate('/settings')}
        type="button"
        aria-label="Settings"
        className="text-gray-400 hover:text-white transition-colors"
    >
            <svg
                viewBox="0 0 24 24"
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                aria-hidden="true"
            >
                <path d="M12 9.75a2.25 2.25 0 1 0 0 4.5 2.25 2.25 0 0 0 0-4.5Z" />
                    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06A2 2 0 1 1 7.04 3.4l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V2a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
            </svg>
    </button>                
</div> 
```                
# Running the Energy MCP Project

## Prerequisites

Make sure you have the following installed:
- Python
- Node.js
- Ollama with `qwen2:7b` model

---

## First Time Setup

These steps only need to be done once.

**1. Activate the virtual environment**
```bash
cd energy-mcp
venv\Scripts\activate        # Windows
source venv/bin/activate     # Mac/Linux
```

**2. Install dependencies**
```bash
pip install mcp openai anthropic chromadb sentence-transformers pypdf python-docx gradio
```

**3. Seed the database**
```bash
python seed_db.py
```
You should see: `Database seeded!`

**4. Ingest documents into the RAG database**

Place your PDF and DOCX files in the `docs/` folder, then run:
```bash
python ingest_docs.py
```

---

## Every Time You Open a New Terminal

Always activate the virtual environment first:
```bash
cd energy-mcp
venv\Scripts\activate        # Windows
source venv/bin/activate     # Mac/Linux
```

You should see `(venv)` at the start of your prompt.

Also make sure Ollama is running:
```bash
ollama serve
```

---

## Running the Terminal (No UI) Version

```bash
python client.py
```

You will see:
```
Connecting to MCP servers...
Loaded 2 tools total:
  - query_readings
  - search_docs

Energy Assistant
Type 'quit' to exit
```


## Windows PowerShell to view logs in real time
```PowerShell
Get-Content server_db.log -Wait
```

**Example questions to try:**
- `What was the max voltage for cust_001 in January?`
- `What was the average current for cust_002 last month?`
- `How do I read my energy bill?`

Type `quit` to exit.

---

## Running the Gradio UI Version

```bash
python app.py
```

Then open your browser and go to:
```
http://localhost:7860
```

You will see a chat window with example questions. Type your question and press Enter.

To stop the server press `Ctrl+C` in the terminal.

---

## Testing Individual Servers with MCP Inspector

To test the energy server in isolation:
```bash
npx @modelcontextprotocol/inspector python server.py
```

To test the RAG server in isolation:
```bash
npx @modelcontextprotocol/inspector python rag_server.py
```

Then open the URL shown in the terminal (e.g. `http://localhost:5173?token=...`).

---

## Troubleshooting

**`ModuleNotFoundError`** — virtual environment is not activated. Run `venv\Scripts\activate`.

**`No such table: readings`** — database not seeded. Run `python seed_db.py`.

**`No such file or directory: ./docs`** — create the docs folder with `mkdir docs`.

**Port already in use** — a previous Python process is still running. Kill it with:
```bash
taskkill /F /IM python.exe   # Windows
```

**Model returns wrong dates** — the system prompt includes today's date automatically. If dates are still wrong try a larger model like `qwen2.5:14b`.

# Run server inspector
- npx @modelcontextprotocol/inspector python server_db.py
- npx @modelcontextprotocol/inspector python server_rag.py


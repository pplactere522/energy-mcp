
# Running the Energy MCP Project (Full Stack)


## Prerequisites

Make sure you have the following installed:
- Python 3.8+
- Node.js 18+
- Ollama with `qwen2:7b` model

---


---

## 1. Backend Setup

These steps only need to be done once per environment.

**a. Create and activate the Python virtual environment**
```bash
cd energy-mcp
venv\Scripts\activate        # Windows
source venv/bin/activate     # Mac/Linux
```

**b. Install Python dependencies**
```bash
pip install mcp openai anthropic chromadb sentence-transformers pypdf python-docx gradio
```

**c. Seed the database**
```bash
cd db
python seed_db.py
```
You should see: `Database seeded!`

**d. Ingest documents into the RAG database (optional)**

Place your PDF and DOCX files in the `docs/` folder, then run:
```bash
python ingest_docs.py
```

---

## 2. Frontend Setup

**a. Install Node.js dependencies**
```bash
cd frontend
npm install
```

**b. Start the frontend dev server**
```bash
npm run dev
```
The app will be available at the URL shown in the terminal (usually http://localhost:5173).

---


---

## 3. Every Time You Open a New Terminal

Always activate the virtual environment first:
```bash
cd energy-mcp
venv\Scripts\activate        # Windows
source venv/bin/activate     # Mac/Linux
```
You should see `(venv)` at the start of your prompt.

For frontend work, just navigate to the `frontend` folder.

Also make sure Ollama is running:
```bash
ollama serve
```

---


---

## 4. Running the Backend Servers

In separate terminals (with the Python venv activated):
```bash
cd backend/src/servers
python server_db.py
python server_rag.py
python server_weather.py
```

Or run the Gradio UI (from `python_project`):
```bash
cd python_project
python app.py
```
Then open your browser to http://localhost:7860

---

## 5. Running the Terminal (No UI) Version

```bash
cd python_project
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



---

## 6. Windows PowerShell to view logs in real time
```PowerShell
Get-Content backend/src/servers/server_db.log -Wait
```

**Example questions to try:**
- `What was the max voltage for cust_001 in January?`
- `What was the average current for cust_002 last month?`
- `How do I read my energy bill?`

Type `quit` to exit.

---




## 7. Testing Individual Servers with MCP Inspector

To test the energy server in isolation:
```bash
npx @modelcontextprotocol/inspector python backend/src/servers/server_db.py
```

To test the RAG server in isolation:
```bash
npx @modelcontextprotocol/inspector python backend/src/servers/server_rag.py
```

Then open the URL shown in the terminal (e.g. `http://localhost:5173?token=...`).

---


---

## 8. Troubleshooting

**`ModuleNotFoundError`** — virtual environment is not activated. Run `venv\Scripts\activate`.

**`No such table: readings`** — database not seeded. Run `python seed_db.py`.

**`No such file or directory: ./docs`** — create the docs folder with `mkdir docs`.

**Port already in use** — a previous Python process is still running. Kill it with:
```bash
taskkill /F /IM python.exe   # Windows
```

**Model returns wrong dates** — the system prompt includes today's date automatically. If dates are still wrong try a larger model like `qwen2.5:14b`.


# Run server inspector
- npx @modelcontextprotocol/inspector python backend/src/servers/server_db.py
- npx @modelcontextprotocol/inspector python backend/src/servers/server_rag.py


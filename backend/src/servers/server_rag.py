import chromadb
from mcp.server import Server
from mcp.server.stdio import stdio_server
from mcp import types
import json
import os
import logging
from sentence_transformers import SentenceTransformer
from auth_utils import require_permission

server = Server("rag-docs")

chroma_client = chromadb.PersistentClient(path="./db/chroma_db")
collection = chroma_client.get_or_create_collection(name="docs")
model = SentenceTransformer("all-MiniLM-L6-v2")

os.makedirs("logs", exist_ok=True)
logging.basicConfig(
    filename="logs/server_rag.log",
    level=logging.DEBUG,
    format="%(asctime)s %(message)s"
)

@server.list_tools()
async def list_tools():
    return [
        get_searchdocs_tool(),
    ]

@server.call_tool()
async def call_tool(name: str, arguments: dict):
    log_msg(f"Tool called: {name}")
    log_msg(f"Arguments: {json.dumps(arguments, indent=2)}")

    denied = require_permission(arguments, "read:docs")
    if denied:
        return denied

    if name == "search_docs":
        return process_search_docs(arguments)

def get_searchdocs_tool() -> types.Tool:
    return types.Tool(
        name="search_docs",
        description="""Search internal company documentation and manuals.
        Use this when a customer asks how something works, has a question
        about their service, needs help understanding their bill, or asks
        anything that would be answered by company documentation.""",
        inputSchema={
            "type": "object",
            "properties": {
                "query": {
                    "type": "string",
                    "description": "The search query to find relevant documentation"
                },
                "num_results": {
                    "type": "integer",
                    "description": "Number of results to return, default 3"
                },
                "_auth_token": {
                    "type": "string",
                    "description": "JWT for authentication/authorization"
                }                    
            },
            "required": ["query", "_auth_token"]
        }
    )

def process_search_docs(arguments: dict):
    query = arguments["query"]
    num_results = arguments.get("num_results", 3)

    # convert query to embedding and search
    query_embedding = model.encode(query).tolist()
    results = collection.query(
        query_embeddings=[query_embedding],
        n_results=num_results
    )

    # format results
    docs = results["documents"][0]
    sources = [m["source"] for m in results["metadatas"][0]]

    response = ""
    for i, (doc, source) in enumerate(zip(docs, sources)):
        response += f"[Source: {source}]\n{doc}\n\n"

    return [types.TextContent(
        type="text",
        text=response if response else "No relevant documentation found."
    )]

def log_msg(msg: str):
    logging.debug(msg)

async def main():
    async with stdio_server() as (read_stream, write_stream):
        await server.run(read_stream, write_stream, server.create_initialization_options())

if __name__ == "__main__":
    import asyncio
    asyncio.run(main())
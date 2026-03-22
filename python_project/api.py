import asyncio
import json
import os
import sys
from datetime import datetime, timedelta
from typing import Optional
from fastapi import FastAPI, HTTPException, Depends, Header
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel
import jwt
from fastapi import FastAPI, HTTPException, Depends, Header
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials

# uvicorn api:app --port 8000 --reload

from mcp_client import EnergyMCPClient

security = HTTPBearer()

# ─────────────────────────────────────────────
# App setup
# ─────────────────────────────────────────────
app = FastAPI(title="Energy Assistant API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"]
)

# ─────────────────────────────────────────────
# Fake users — simulates MySQL customer table
# ─────────────────────────────────────────────
FAKE_USERS = {
    "pete": {
        "password": "password123",
        "uid": "u001",
        "name": "Pete",
        "devices": ["dev001", "dev002"]
    },
    "tania": {
        "password": "password123",
        "uid": "u002",
        "name": "Tania",
        "devices": ["dev003"]
    },
    "sophia": {
        "password": "password123",
        "uid": "u003",
        "name": "Sophia",
        "devices": ["dev004"]
    },
    "gabriella": {
        "password": "password123",
        "uid": "u004",
        "name": "Gabriella",
        "devices": ["dev005"]
    },            
}

JWT_SECRET = "dev-secret-key-change-in-production"
JWT_EXPIRY = 24  # hours

# ─────────────────────────────────────────────
# MCP client — one instance shared across requests
# ─────────────────────────────────────────────
mcp_client: Optional[EnergyMCPClient] = None

# ─────────────────────────────────────────────
# Request/Response models
# ─────────────────────────────────────────────
class LoginRequest(BaseModel):
    username: str
    password: str

class ChatRequest(BaseModel):
    message: str
    history: list = []

# ─────────────────────────────────────────────
# Auth helpers
# ─────────────────────────────────────────────
def create_token(username: str, uid: str) -> str:
    payload = {
        "username": username,
        "uid": uid,
        "exp": datetime.utcnow() + timedelta(hours=JWT_EXPIRY)
    }
    return jwt.encode(payload, JWT_SECRET, algorithm="HS256")

def verify_token(credentials: HTTPAuthorizationCredentials = Depends(security)) -> dict:
    token = credentials.credentials
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=["HS256"])
        return payload
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")

# ─────────────────────────────────────────────
# Startup — initialize MCP client
# ─────────────────────────────────────────────
@app.on_event("startup")
async def startup():
    global mcp_client
    mcp_client = EnergyMCPClient()
    await mcp_client.initialize()
    print("MCP client initialized")

# ─────────────────────────────────────────────
# Endpoints
# ─────────────────────────────────────────────
@app.post("/auth/login")
async def login(request: LoginRequest):
    user = FAKE_USERS.get(request.username.lower())
    if not user or user["password"] != request.password:
        raise HTTPException(status_code=401, detail="Invalid username or password")
    
    token = create_token(request.username, user["uid"])
    return {
        "token": token,
        "name": user["name"],
        "uid": user["uid"],
        "devices": user["devices"]
    }

@app.get("/auth/me")
async def me(user: dict = Depends(verify_token)):
    username = user["username"]
    user_data = FAKE_USERS.get(username, {})
    return {
        "username": username,
        "uid": user["uid"],
        "name": user_data.get("name"),
        "devices": user_data.get("devices", [])
    }

@app.post("/chat")
async def chat(request: ChatRequest, user: dict = Depends(verify_token)):
    if not mcp_client:
        raise HTTPException(status_code=503, detail="MCP client not ready")

    # inject the authenticated user's UID into the client
    mcp_client.current_uid = user["uid"]

    async def generate():
        async for chunk in mcp_client.stream_chat(request.message, request.history):
            # send each chunk as a server sent event
            yield f"data: {json.dumps({'chunk': chunk})}\n\n"
        yield "data: [DONE]\n\n"

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no"
        }
    )



DOWNLOADS_DIR = "downloads"

@app.get("/charts/{filename}")
async def get_chart(filename: str):
    filepath = os.path.join(DOWNLOADS_DIR, filename)
    if not os.path.exists(filepath):
        raise HTTPException(status_code=404, detail="Chart not found")
    return FileResponse(
        filepath,
        media_type="image/png",
        headers={"Content-Disposition": f"attachment; filename={filename}"}
    )

@app.get("/charts/{filename}/view")
async def view_chart(filename: str):
    filepath = os.path.join(DOWNLOADS_DIR, filename)
    if not os.path.exists(filepath):
        raise HTTPException(status_code=404, detail="Chart not found")
    return FileResponse(filepath, media_type="image/png")

@app.get("/devices")
async def get_devices(user: dict = Depends(verify_token)):
    username = user["username"]
    user_data = FAKE_USERS.get(username, {})
    return {"devices": user_data.get("devices", [])}
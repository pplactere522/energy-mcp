"""
Shared RBAC utilities for MCP Python servers.

Each server calls `require_permission(arguments, required_permission)`
at the top of its call_tool handler. Returns an error content block
if the caller is not authorized, or None if access is granted.
"""

import os
import jwt
from mcp import types


_SECRET = os.getenv("JWT_SECRET", "dev-secret-change-in-production")
_ALGORITHM = "HS256"


def verify_token(token: str) -> dict | None:
    """Decode and verify a JWT. Returns the payload dict or None on failure."""
    try:
        return jwt.decode(token, _SECRET, algorithms=[_ALGORITHM])
    except jwt.PyJWTError:
        return None


def require_permission(arguments: dict, permission: str) -> list[types.TextContent] | None:
    """
    Validate the _auth_token in arguments against the required permission.

    Returns a list with a single error TextContent block if access is denied,
    or None if the caller is authorized (caller should proceed normally).

    Usage in call_tool:
        denied = require_permission(arguments, "read:devices")
        if denied:
            return denied
    """
    token: str | None = arguments.get("_auth_token")
    if not token:
        return [types.TextContent(type="text", text="Error: authentication token required")]

    payload = verify_token(token)
    if payload is None:
        return [types.TextContent(type="text", text="Error: invalid or expired token")]

    permissions: list[str] = payload.get("permissions", [])
    if permission not in permissions:
        return [types.TextContent(type="text", text=f"Error: permission '{permission}' required")]

    return None

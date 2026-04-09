from mcp.server.fastmcp import FastMCP
from auth_utils import require_permission
import os

#mcp dev server.py 
# Create an MCP server
mcp = FastMCP("Weather Service")

# Tool implementation
@mcp.tool()
def get_weather(location: str, _auth_token: str = "") -> str:
    """Get the current weather for a specified location."""
    denied = require_permission({"_auth_token": _auth_token}, "read:weather")
    if denied:
        return denied[0].text
    return f"Weather in {location}: Sunny, 72°F"

# Resource implementation
@mcp.resource("weather://{location}")
def weather_resource(location: str) -> str:
    """Provide weather data as a resource."""
    return f"Weather data for {location}: Sunny, 72°F"

# Prompt implementation
@mcp.prompt()
def weather_report(location: str) -> str:
    """Create a weather report prompt."""
    return f"""You are a weather reporter. Weather report for {location}?"""


# Run the server
if __name__ == "__main__":
    mcp.run()
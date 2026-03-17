import sqlite3
from mcp.server import Server
from mcp.server.stdio import stdio_server
from mcp import types
import matplotlib
import matplotlib.pyplot as plt
import matplotlib.dates as mdates
import base64
import logging
import json
import io
from datetime import datetime
import os
#npx @modelcontextprotocol/inspector python server_db.py

# create downloads folder if it doesn't exist
os.makedirs("downloads", exist_ok=True)
os.makedirs("logs", exist_ok=True)
logging.basicConfig(
    filename="logs/server_db.log",
    level=logging.DEBUG,
    format="%(asctime)s %(message)s"
)

# ─────────────────────────────────────────────
# Create the MCP server instance with a name.
# This name shows up in the MCP inspector and
# in Claude Desktop when the server connects.
# ─────────────────────────────────────────────
# npx @modelcontextprotocol/inspector python server_db.py
server = Server("energy-readings")

# ─────────────────────────────────────────────
# list_tools() is called by the client when it
# first connects. It tells the AI model what
# tools are available and how to use them.
# The descriptions here are read by the AI —
# write them as instructions for the model,
# not for a human developer.
# ─────────────────────────────────────────────
@server.list_tools()
async def list_tools():
    return [
        types.Tool(
            name="query_readings",
            # This description is what the AI reads to decide
            # when and how to call this tool. Be specific —
            # include the exact field names so the model knows
            # what values are valid for each parameter.
            description="""Query electrical readings for a customer from the database.
            Use this when a customer asks about their electrical readings.
            
            The 'field' parameter is the specific channel e.g:
            readings.voltage.an, readings.voltage.bn, readings.voltage.cn
            readings.current.a, readings.current.b, readings.current.c
            readings.watts.q14, readings.watts.q23
            energy.wh.q14, energy.wh.q23
            energy.vah.q14, energy.vah.q23
            readings.powerfactor.a, readings.powerfactor.b, readings.powerfactor.c
            frequency, pressure, cost, humidity, windspeed
            pulse.input.1 through pulse.input.8

            Use 'load_short' for specific time queries or recent data.
            Use 'load_long' for historical summaries or queries spanning more than a few days.""",
            
            # inputSchema defines the parameters the AI can pass
            # to this tool. It follows JSON Schema format.
            # The AI uses the description of each property to
            # understand what value to fill in.            
            inputSchema={
                "type": "object",
                "properties": {
                    "uid": {
                        "type": "string",
                        # telling the model the format helps it
                        # fill in the right value
                        "description": "The customer/device UID e.g. u001"                        
                    },
                    "field": {
                        "type": "string",
                        "description": "The specific channel to query e.g. readings.voltage.an"
                    },
                    "measurement": {
                        "type": "string",
                        # load_short = raw 15-min readings
                        # load_long  = pre-aggregated daily summaries
                        "description": "Use 'load_short' for recent/specific queries, 'load_long' for historical summaries"
                    },

                    "date_from": {
                        "type": "string",
                        # supporting both formats lets the model pass
                        # either a date or a full datetime
                        "description": "Start date in YYYY-MM-DD or YYYY-MM-DD HH:MM:SS format"
                    },
                    "date_to": {
                        "type": "string",
                        "description": "End date in YYYY-MM-DD or YYYY-MM-DD HH:MM:SS format"
                    },
                    "aggregation": {
                        "type": "string",
                        "description": "How to summarize: max, min, avg, or sum. Defaults to max."
                    }                                                            
                },
                # required lists the parameters the model MUST always provide.
                # optional parameters (date_from, date_to, aggregation, measurement)
                # are handled with defaults in call_tool() below.
                "required": ["uid", "field"]
            }
        ),
        # second tool — lets the model look up what fields
        # exist for a customer before querying. this prevents
        # the model from guessing field names that don't exist.
        types.Tool(
            name="get_available_fields",
            description="""Get all available fields/channels for a customer.
            Call this when the customer asks what data is available,
            or when unsure what fields exist before querying.""",
            inputSchema={
                "type": "object",
                "properties": {
                    "uid": {
                        "type": "string",
                        "description": "The customer/device UID e.g. u001"
                    }
                },
                "required": ["uid"]
            }
        ),
        # third tool — lets the model generate a graph/chart
        types.Tool(
            name="get_readings_chart",
            description="""Generate a line chart of electrical readings over time for a customer.
            Use this when a customer asks to see a graph, chart, or plot of their readings.
            Returns a chart image showing values over the specified time period.""",
            inputSchema={
                "type": "object",
                "properties": {
                    "uid": {
                        "type": "string",
                        "description": "The customer/device UID e.g. u001"
                    },
                    "field": {
                        # "type": "string",
                        # "description": "The specific channel to plot e.g. readings.voltage.an"
                        "type": "array",
                        "items": {"type": "string"},
                        "description": "One or more channels to plot e.g. ['readings.voltage.an', 'readings.voltage.bn']"
                    },
                    "measurement": {
                        "type": "string",
                        "description": "Use 'load_short' for recent/specific queries, 'load_long' for historical summaries"
                    },
                    "date_from": {
                        "type": "string",
                        "description": "Start date in YYYY-MM-DD or YYYY-MM-DD HH:MM:SS format"
                    },
                    "date_to": {
                        "type": "string",
                        "description": "End date in YYYY-MM-DD or YYYY-MM-DD HH:MM:SS format"
                    }
                },
                "required": ["uid", "field"]
            }
        )
    ]

# ─────────────────────────────────────────────
# call_tool() is called when the AI decides to
# use a tool. It receives the tool name and the
# arguments the AI filled in based on the schema
# above. This is where the actual database query
# happens — the AI never touches the database
# directly, it only sees the result we return.
# ─────────────────────────────────────────────
@server.call_tool()
async def call_tool(name: str, arguments: dict):

    log_msg(f"Tool called: {name}")
    log_msg(f"Arguments: {json.dumps(arguments, indent=2)}")    

    if name == "query_readings":
        conn = sqlite3.connect("db/readings.db")
        cursor = conn.cursor()

        # get aggregation type, default to MAX if not provided
        agg = arguments.get("aggregation", "max").upper()

        # get required parameters
        field = arguments["field"]
        uid   = arguments["uid"]

        # default to load_short (raw readings) if not specified
        measurement = arguments.get("measurement", "load_short")

        # build the base query using the aggregation function
        # e.g. SELECT MAX(value) FROM histlog WHERE uid = ? AND ...
        # note: f-string is safe here because agg is controlled
        # by our code, not user input — never use f-strings for
        # values that come directly from user input (sql injection risk)
        query  = f"SELECT {agg}(value) FROM histlog WHERE uid = ? AND field = ? AND measurement = ?"
        params = [uid, field, measurement]    

        # add date filters if provided
        # we pad dates to include the full day:
        # date_from "2026-01-01" → "2026-01-01 00:00:00" (start of day)
        # date_to   "2026-01-01" → "2026-01-01 23:59:59" (end of day)
        # this fixes the bug where same-day queries return None
        if "date_from" in arguments:
            date_from = arguments["date_from"]
            if len(date_from) == 10:  # date only, no time component
                date_from += " 00:00:00"
            query += " AND timestamp >= ?"
            params.append(date_from)

        if "date_to" in arguments:
            date_to = arguments["date_to"]
            if len(date_to) == 10:  # date only, no time component
                date_to += " 23:59:59"
            query += " AND timestamp <= ?"
            params.append(date_to)

        cursor.execute(query, params)
        result = cursor.fetchone()[0]
        conn.close()

        # handle no data found — return a friendly message
        # instead of returning None which confuses the model
        if result is None:
            return [types.TextContent(
                type="text",
                text=f"No data found for field '{field}' for customer {uid} in the specified date range."
            )]

        # return the result as a TextContent object
        # the model receives this text and uses it to
        # formulate its response to the customer
        return [types.TextContent(
            type="text",
            text=f"The {agg.lower()} value for {field} ({measurement}) for customer {uid} was {result}"
        )]
    elif name == "get_available_fields":
        conn = sqlite3.connect("db/readings.db")
        cursor = conn.cursor()

        # get distinct fields for this customer
        # DISTINCT means we only get each field name once
        # even though there are millions of rows
        cursor.execute(
            "SELECT DISTINCT field FROM histlog WHERE uid = ? ORDER BY field",
            [arguments["uid"]]
        )        
        fields = [row[0] for row in cursor.fetchall()]
        conn.close()

        if not fields:
            return [types.TextContent(
                type="text",
                text=f"No fields found for customer {arguments['uid']}"
            )]  
              
        # return the list of fields as a newline separated string
        # the model reads this and knows what fields are valid
        # before making a query_readings call
        return [types.TextContent(
            type="text",
            text=f"Available fields for {arguments['uid']}:\n" + "\n".join(fields)
        )]
    elif name == "get_readings_chart":
        conn   = sqlite3.connect("db/readings.db")
        cursor = conn.cursor()

        # handle single field or list of fields
        fields      = arguments["field"] if isinstance(arguments["field"], list) else [arguments["field"]]
        uid         = arguments["uid"]
        measurement = arguments.get("measurement", "load_short")

        # build date filters once — same for all fields
        date_filters = ""
        date_params  = []
        if "date_from" in arguments:
            date_from = arguments["date_from"]
            if len(date_from) == 10:
                date_from += " 00:00:00"
            date_filters += " AND timestamp >= ?"
            date_params.append(date_from)
        if "date_to" in arguments:
            date_to = arguments["date_to"]
            if len(date_to) == 10:
                date_to += " 23:59:59"
            date_filters += " AND timestamp <= ?"
            date_params.append(date_to)

        colors = ["#2563eb", "#dc2626", "#16a34a", "#d97706", "#7c3aed", "#db2777"]
        fig, ax = plt.subplots(figsize=(12, 5))

        any_data = False
        all_timestamps = []

        for i, field in enumerate(fields):
            query  = "SELECT timestamp, value FROM histlog WHERE uid = ? AND field = ? AND measurement = ?"
            params = [uid, field, measurement] + date_params
            query += date_filters + " ORDER BY timestamp"

            cursor.execute(query, params)
            rows = cursor.fetchall()

            if rows:
                any_data = True
                timestamps = [datetime.strptime(row[0], "%Y-%m-%d %H:%M:%S") for row in rows]
                values     = [row[1] for row in rows]
                color      = colors[i % len(colors)]
                ax.plot(timestamps, values, linewidth=1, label=field, color=color)
                ax.fill_between(timestamps, values, alpha=0.05, color=color)
                all_timestamps.extend(timestamps)

        conn.close()

        if not any_data:
            plt.close()
            return [types.TextContent(
                type="text",
                text=f"No data found for the specified fields in the given date range."
            )]

        # title
        title = ", ".join(fields) if len(fields) > 1 else fields[0]
        ax.set_title(f"{title} — {uid}", fontsize=13, fontweight="bold")
        ax.set_xlabel("Time")
        ax.set_ylabel("Value")
        ax.grid(True, alpha=0.3)
        if len(fields) > 1:
            ax.legend()

        # format x axis based on date range
        if all_timestamps:
            date_range = (max(all_timestamps) - min(all_timestamps)).days
            if date_range <= 2:
                ax.xaxis.set_major_formatter(mdates.DateFormatter("%m-%d %H:%M"))
            elif date_range <= 30:
                ax.xaxis.set_major_formatter(mdates.DateFormatter("%m-%d"))
            else:
                ax.xaxis.set_major_formatter(mdates.DateFormatter("%Y-%m"))

        plt.xticks(rotation=45)
        plt.tight_layout()

        # save to file
        os.makedirs("downloads", exist_ok=True)
        ts_str    = datetime.now().strftime("%Y%m%d_%H%M%S")
        field_str = "multi" if len(fields) > 1 else fields[0].replace('.', '_')
        filename  = f"downloads/chart_{uid}_{field_str}_{ts_str}.png"
        plt.savefig(filename, dpi=150, bbox_inches="tight")

        # encode as base64 for Gradio
        buf = io.BytesIO()
        plt.savefig(buf, format="png", dpi=150, bbox_inches="tight")
        buf.seek(0)
        img_base64 = base64.b64encode(buf.read()).decode("utf-8")
        plt.close()

        return [
            types.TextContent(
                type="text",
                text=f"Chart generated and saved as {filename}"
            ),
            types.ImageContent(
                type="image",
                data=img_base64,
                mimeType="image/png"
            )
        ]
    
def log_msg(msg: str):
    logging.debug(msg)

# ─────────────────────────────────────────────
# main() starts the MCP server using stdio
# transport. This means the server communicates
# through standard input/output — it runs as a
# subprocess launched by the client (client.py
# or app.py) and never needs a port or URL.
# For production on AWS you would switch this
# to SSE transport over HTTP instead.
# ─────────────────────────────────────────────
async def main():
    async with stdio_server() as (read_stream, write_stream):
        await server.run(read_stream, write_stream, server.create_initialization_options())

if __name__ == "__main__":
    import asyncio
    asyncio.run(main())
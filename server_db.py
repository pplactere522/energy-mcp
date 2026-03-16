import sqlite3
from mcp.server import Server
from mcp.server.stdio import stdio_server
from mcp import types
#npx @modelcontextprotocol/inspector python server_db.py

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
    if name == "query_readings":
        conn = sqlite3.connect("readings.db")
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
        conn = sqlite3.connect("readings.db")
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
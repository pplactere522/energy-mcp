import sqlite3
from mcp.server import Server
from mcp.server.stdio import stdio_server
from mcp import types
from collections import defaultdict
import base64
import logging
import json
import io
from datetime import datetime, timedelta
import os
import csv
import matplotlib
from auth_utils import require_permission
matplotlib.use("Agg")    
import matplotlib.pyplot as plt
import matplotlib.dates as mdates       
from matplotlib.patches import Patch
import matplotlib.gridspec as gridspec
import matplotlib.font_manager
import numpy as np

matplotlib.font_manager._load_fontmanager(try_read_cache=True)  # use cache
plt.rcParams['font.family'] = 'DejaVu Sans'  # use built-in font, no scanning

DB_PATH="db/readings.db"

logging.getLogger('matplotlib.font_manager').setLevel(logging.ERROR)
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
        get_query_readings_tool(),
        get_available_fields_tool(),
        get_devices(),
        get_readings_chart_tool(),
        get_trigger_events_tool(),
        get_plot_waveform_tool(),
        get_analyze_harm_tool(),
        get_pqevents_tool(),
        get_compare_pqevents_tool(),
        get_detect_anomonly_tool(),
        get_reportgen_tool(),
        get_comparedevices_tool(),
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

    # tools that generate reports require run:reports; all others require read:devices
    required_perm = "run:reports" if name == "generate_report" else "read:devices"
    denied = require_permission(arguments, required_perm)
    if denied:
        return denied

    if name == "query_readings":
        return process_query_readings(arguments)
    elif name == "get_devices":
        return process_get_devices(arguments)
    elif name == "get_available_fields":
        return process_get_available_fields(arguments)
    elif name == "get_readings_chart":
        return process_get_readings_chart(arguments)    
    elif name == "get_trigger_events":
        return process_get_trigger_events(arguments)
    elif name == "plot_waveform":
        return process_plot_waveform(arguments)
    # analyze harmonics
    elif name == "anayze_harmonics":
        return process_analyze_harmonics(arguments)
    # get_pq_events
    elif name == "get_pq_events":
        return process_get_pqevents(arguments)
    # compare_pq_evnets
    elif name == "compare_pq_events":
        return process_compare_pqevents(arguments) 
    elif name == "detect_anomalies":
        return process_detect_anomalies(arguments)
    elif name == "generate_report":
        return process_genreport(arguments)
    elif name == "compare_devices":
        return process_compare_devices(arguments)
        
def get_query_readings_tool() -> types.Tool:
    return types.Tool(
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
        pulse.input.1 through pulse.input.8""",
        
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
                    "description": "The customer/device UID"                        
                },
                "device_id": {
                    "type": "string",
                    "description": "Specific device ID to query. Omit to query across all devices for the uid. If the user is on a device page, always use that device's ID."
                },                
                "field": {
                    "type": "string",
                    "description": "The specific channel to query e.g. readings.voltage.an"
                },
                "measurement": {
                    "type": "string",
                    # load_short = raw 15-min readings
                    "description": "Use 'load_short' for recent/specific queries"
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
                },
                "_auth_token": {
                    "type": "string",
                    "description": "JWT for authentication/authorization"
                }                                                        
            },
            # required lists the parameters the model MUST always provide.
            # optional parameters (date_from, date_to, aggregation, measurement)
            # are handled with defaults in call_tool() below.
            "required": ["uid", "field", "_auth_token"]
        }
    )

def get_available_fields_tool() -> types.Tool:
    return types.Tool(
        name="get_available_fields",
        description="""Get all available fields/channels for a customer.
        Call this when the customer asks what data is available,
        or when unsure what fields exist before querying.""",
        inputSchema={
            "type": "object",
            "properties": {
                "uid": {
                    "type": "string",
                    "description": "The customer UID"
                },
                "_auth_token": {
                    "type": "string",
                    "description": "JWT for authentication/authorization"
                }                    
            },
            "required": ["uid", "_auth_token"]
        }
    )

def get_devices() -> types.Tool:
    return types.Tool(
        name="get_devices",
        description="""Get the list of devices/meters for a customer. 
        Use this when the user mentions a device by name to resolve it to a device_id,
        or when you need to know what devices are available.""",
        inputSchema={
            "type": "object",
            "properties": {
                "uid": {
                    "type": "string",
                    "description": "The customer UID"
                },
                "_auth_token": {
                    "type": "string",
                    "description": "JWT for authentication/authorization"
                }                    
            },
            "required": ["uid", "_auth_token"]
        }
    )

def get_comparedevices_tool() -> types.Tool:
    return types.Tool(
        name="compare_devices",
        description="""Compare electrical readings across multiple devices on a single chart.
        Use when a customer wants to see how devices compare to each other for a given field.
        Returns a chart image and a download link.""",
        inputSchema={
            "type": "object",
            "properties": {
                "uid": {
                    "type": "string",
                    "description": "Customer UID"
                },
                "device_ids": {
                    "type": "array",
                    "items": {"type": "string"},
                    "description": "List of device IDs to compare. Minimum 2, maximum 10."
                },
                "field": {
                    "type": "string",
                    "description": "Field to compare e.g. voltage.an, current.a, power_factor, watts"
                },
                "hours": {
                    "type": "integer",
                    "description": "How many hours of history to plot. Defaults to 24."
                },
                "date_from": {
                    "type": "string",
                    "description": "Start date YYYY-MM-DD for absolute date ranges."
                },
                "date_to": {
                    "type": "string",
                    "description": "End date YYYY-MM-DD for absolute date ranges."
                },
                "_auth_token": {
                    "type": "string",
                    "description": "JWT for authentication/authorization"
                }                            
            },
            "required": ["uid", "device_ids", "field", "_auth_token"]
        }
    )

def get_readings_chart_tool() -> types.Tool:
    return types.Tool(
        name="get_readings_chart",
        description="""Generate a line chart of electrical readings over time for a customer.
        Use this when a customer asks to see a graph, chart, or plot of their readings.
        Returns a chart image showing values over the specified time period.""",
        inputSchema={
            "type": "object",
            "properties": {
                "uid": {
                    "type": "string",
                    "description": "The customer/device UID"
                },
                "device_id": {
                    "type": "string",
                    "description": "Specific device ID to query. Omit to query across all devices for the uid. If the user is on a device page, always use that device's ID."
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
                    "description": "Use 'load_short' for recent/specific queries"
                },
                "date_from": {
                    "type": "string",
                    "description": "Start date in YYYY-MM-DD or YYYY-MM-DD HH:MM:SS format"
                },
                "date_to": {
                    "type": "string",
                    "description": "End date in YYYY-MM-DD or YYYY-MM-DD HH:MM:SS format"
                },
                "_auth_token": {
                    "type": "string",
                    "description": "JWT for authentication/authorization"
                }
            },
            "required": ["uid", "field", "_auth_token"]
        }
    )

def get_trigger_events_tool() -> types.Tool:
    return types.Tool(
        name="get_trigger_events",
        description="""Get a list of waveform trigger events for a customer.
        Use this when a customer asks about power events, disturbances,
        sags, swells or trigger history.
        Returns event ID, trigger type, trigger time, duration and RMS values.
        Always use the event ID from results when calling other waveform tools.""",
        inputSchema={
            "type": "object",
            "properties": {
                "uid": {
                    "type": "string",
                    "description": "Customer UID"
                },
                "device_id": {
                    "type": "string",
                    "description": "Device/meter ID e.g. dev001. Optional - omit to get all devices."
                },
                "date_from": {
                    "type": "string",
                    "description": "Start date YYYY-MM-DD or YYYY-MM-DD HH:MM:SS"
                },
                "date_to": {
                    "type": "string",
                    "description": "End date YYYY-MM-DD or YYYY-MM-DD HH:MM:SS"
                },
                "trigger_type": {
                    "type": "string",
                    "description": "Filter by trigger type: threshold, manual, or digital. Optional."
                },
                "limit": {
                    "type": "integer",
                    "description": "Maximum number of events to return. Default 20."
                },
                "rms_min": {
                    "type": "number",
                    "description": "Filter events where any voltage channel RMS is below this value in volts. Use for sag/undervoltage queries."
                },
                "rms_max": {
                    "type": "number",
                    "description": "Filter events where any voltage channel RMS is above this value in volts. Use for swell/overvoltage queries."
                },
                "_auth_token": {
                    "type": "string",
                    "description": "JWT for authentication/authorization"
                }
            },
            "required": ["uid", "_auth_token"]
        }
    )

def get_plot_waveform_tool() -> types.Tool:
    return types.Tool(
        name="plot_waveform",
        description="""Generate a waveform chart for a specific trigger event.
        Shows voltage (VAN, VBN, VCB) and current (IA, IB, IC) channels.
        Use this when a customer asks tosee or plot a waveform event.
        Requires and event ID from get_trigger_events.""",
        inputSchema={
            "type": "object",
            "properties": {
                "event_id": {
                    "type": "integer",
                    "description": "Waveform event ID from get_trigger_events"
                },
                "_auth_token": {
                    "type": "string",
                    "description": "JWT for authentication/authorization"
                }                    
            },
            "required": ["event_id", "_auth_token"]
        }
    )

def get_analyze_harm_tool() -> types.Tool:
    return types.Tool(
        name="analyze_harmonics",
        description="""Analyze harmonics and calculate THD for a waveform event.
        Runs FFT on the raw samples to extract harmonic magnitudes up to the 50th harmonic.
        Use this when a customer asks about power quality, THD, or harmonic distortion.
        Requires an event ID from get_trigger_events.""",
        inputSchema={
            "type": "object",
            "properties": {
                "event_id": {
                    "type": "integer",
                    "description": "Waveform event ID from get_trigger_events"
                },
                "channel": {
                    "type": "string",
                    "description": "Channel to analyze: van, vbn, vcn, ia, ib, or ic"
                },
                "_auth_token": {
                    "type": "string",
                    "description": "JWT for authentication/authorization"
                }                    
            },
            "required": ["event_id", "channel", "_auth_token"]
        }
    )
    
def get_pqevents_tool() -> types.Tool:
    return types.Tool(
        name="get_pq_events",
        description="""Get power quality events for a customer.
        Use this when a customer asks about power quality issues, 
        sags, swells, interruptions, overvoltage or undervoltage events.
        Returns event details including exception type, duration and threshold.""",
        inputSchema={
            "type": "object",
            "properties": {
                "uid": {
                    "type": "string",
                    "description": "Customer UID"
                },
                "device_id": {
                    "type": "string",
                    "description": "Device/meter ID. Optional."
                },
                "date_from": {
                    "type": "string",
                    "description": "Start date YYYY-MM-DD or YYYY-MM-DD HH:MM:SS"
                },
                "date_to": {
                    "type": "string",
                    "description": "End date YYYY-MM-DD or YYYY-MM-DD HH:MM:SS"
                },
                "exception_type": {
                    "type": "string",
                    "description": "Filter by type: sag, swell, interruption, overvoltage, undervoltage. Optional."
                },
                "limit": {
                    "type": "integer",
                    "description": "Maximum number of events to return. Default 20."
                },
                "_auth_token": {
                    "type": "string",
                    "description": "JWT for authentication/authorization"
                }                    
            },
            "required": ["uid", "_auth_token"]
        }
    )

def get_compare_pqevents_tool() -> types.Tool:
    return types.Tool(
        name="compare_pq_events",
        description="""Compare two power quality events side by side.
        Use this when a customer asks to compare events or wants to see 
        differences between two disturbances.
        Requires two event IDs from get_pq_events.""",
        inputSchema={
            "type": "object",
            "properties": {
                "event_id_1": {
                    "type": "integer",
                    "description": "First PQ event ID"
                },
                "event_id_2": {
                    "type": "integer",
                    "description": "Second PQ event ID"
                },
                "_auth_token": {
                    "type": "string",
                    "description": "JWT for authentication/authorization"
                }                    
            },
            "required": ["event_id_1", "event_id_2", "_auth_token"]
        }
    )        

def get_detect_anomonly_tool() -> types.Tool:
    return types.Tool(
        name="detect_anomalies",
        description="""Scan electrical readings for anomalies and issues.
        Use this when a customer asks about anomalies, issues, problems, 
        anything unusual, or wants a health check of their readings.
        Detects: voltage out of range, current spikes, and power factor decline.
        Defaults to current month if no date range specified.""",
        inputSchema={
            "type": "object",
            "properties": {
                "uid": {
                    "type": "string",
                    "description": "Customer UID"
                },
                "device_id": {
                    "type": "string",
                    "description": "Device/meter ID. Optional — checks all devices if omitted."
                },
                "date_from": {
                    "type": "string",
                    "description": "Start date YYYY-MM-DD. Defaults to first day of current month."
                },
                "date_to": {
                    "type": "string",
                    "description": "End date YYYY-MM-DD. Defaults to today."
                },
                "_auth_token": {
                    "type": "string",
                    "description": "JWT for authentication/authorization"
                }                    
            },
            "required": ["uid", "_auth_token"]
        }
    )

def get_reportgen_tool() -> types.Tool:
    return types.Tool(
        name="generate_report",
        description="""Generate a CSV report for a customer covering their electrical readings.
        Includes max/min/avg for all channels, anomaly summary, PQ events and waveform events.
        Use this when a customer asks for a report, summary, or export of their data.
        Returns a download link for the CSV file.""",
        inputSchema={
            "type": "object",
            "properties": {
                "uid": {
                    "type": "string",
                    "description": "Customer UID"
                },
                "device_id": {
                    "type": "string",
                    "description": "Device/meter ID. Optional."
                },
                "date_from": {
                    "type": "string",
                    "description": "Start date YYYY-MM-DD"
                },
                "date_to": {
                    "type": "string",
                    "description": "End date YYYY-MM-DD"
                },
                "_auth_token": {
                    "type": "string",
                    "description": "JWT for authentication/authorization"
                }                    
            },
            "required": ["uid", "date_from", "date_to", "_auth_token"]
        }
    )

def process_query_readings(arguments: dict) -> list[types.TextContent]:
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    # get aggregation type, default to MAX if not provided
    agg = arguments.get("aggregation", "max").upper()

    # get required parameters
    field = arguments["field"]
    uid   = arguments["uid"]
    device_id = arguments.get("device_id")  # optional

    # default to load_short (raw readings) if not specified
    measurement = arguments.get("measurement", "load_short")

    # build the base query using the aggregation function
    # e.g. SELECT MAX(value) FROM histlog WHERE uid = ? AND ...
    # note: f-string is safe here because agg is controlled
    # by our code, not user input — never use f-strings for
    # values that come directly from user input (sql injection risk)
    query  = f"SELECT {agg}(value) FROM histlog WHERE uid = ? AND field = ? AND measurement = ?"
    params = [uid, field, measurement]    

    # add device filter only if provided
    if device_id:
        query += " AND device_id = ?"
        params.append(device_id)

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

    #device_label = f"device {device_id}" if device_id else "all devices"
    cursor.execute(
        "SELECT name FROM devices WHERE uid = ? AND device_id = ?",
        [uid, device_id]
    )
    meter = cursor.fetchone()
    device_label = meter[0] if meter else (device_id or "all devices")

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
        text=f"The {agg.lower()} value for {field} ({measurement}) for customer {uid} on {device_label} was {result}"
    )]

def process_get_devices(arguments: dict):
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    uid = arguments["uid"]

    cursor.execute(
        "SELECT device_id, name, serial, location FROM devices WHERE uid = ?",
        [uid]
    )
    devices = cursor.fetchall()
    conn.close()
    
    result = [{"device_id": r[0], "name": r[1], "serial": r[2], "location": r[3]} for r in devices]
    
    return [types.TextContent(
        type="text",
        text=str(result)
    )]
    
def process_compare_devices(arguments: dict):
    uid = arguments["uid"]
    device_ids = arguments["device_ids"]
    field = arguments["field"]
    hours = int(arguments.get("hours", 24))
    use_hours = True

    if len(device_ids) < 2:
        return [types.TextContent(type="text", text="Please provide at least 2 device IDs to compare.")]
 
    date_filters = ""
    date_params  = []
    if "date_from" in arguments:
        use_hours = False
        date_from = arguments["date_from"]
        if len(date_from) == 10:
            date_from += " 00:00:00"
        date_filters += " AND timestamp >= ?"
        date_params.append(date_from)
    if "date_to" in arguments:
        use_hours = False
        date_to = arguments["date_to"]
        if len(date_to) == 10:
            date_to += " 23:59:59"
        date_filters += " AND timestamp <= ?"
        date_params.append(date_to)

    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    cutoff = (datetime.now() - timedelta(hours=hours)).strftime("%Y-%m-%d %H:%M:%S")
    placeholders = ",".join("?" * len(device_ids))

    if use_hours:
        cursor.execute(f"""
            SELECT device_id, timestamp, value
            FROM histlog
            WHERE uid = ?
            AND device_id IN ({placeholders})
            AND field = ?
            AND timestamp >= ?
            ORDER BY timestamp ASC
        """, [uid] + device_ids + [field, cutoff])
    else:
        cursor.execute(f"""
            SELECT device_id, timestamp, value
            FROM histlog
            WHERE uid = ?
            AND device_id IN ({placeholders})
            AND field = ?
            {date_filters}
            ORDER BY timestamp ASC
        """, [uid] + device_ids + [field] + date_params)

    rows = cursor.fetchall()

    # Resolve friendly names
    cursor.execute(f"""
        SELECT device_id, name FROM devices
        WHERE uid = ? AND device_id IN ({placeholders})
    """, [uid] + device_ids)
    name_map = {r[0]: r[1] for r in cursor.fetchall()}
    conn.close()

    if not rows:
        return [types.TextContent(type="text", text="No data found for the selected devices and time range.")]

    # Group by device
    from collections import defaultdict
    device_data = defaultdict(list)
    for device_id, timestamp, value in rows:
        ts = datetime.strptime(timestamp, "%Y-%m-%d %H:%M:%S")
        device_data[device_id].append((ts, value))

    # Plot
    colors = ['#6366f1', '#f59e0b', '#10b981', '#ef4444', '#3b82f6', '#ec4899', '#14b8a6', '#f97316']
    fig, ax = plt.subplots(figsize=(12, 5))
    fig.patch.set_facecolor('#1f2937')
    ax.set_facecolor('#111827')

    for i, device_id in enumerate(device_ids):
        if device_id not in device_data:
            continue
        timestamps, values = zip(*device_data[device_id])
        label = name_map.get(device_id, device_id)
        ax.plot(timestamps, values, color=colors[i % len(colors)], linewidth=1.5, label=label)

    ax.xaxis.set_major_formatter(mdates.DateFormatter('%m/%d %H:%M'))
    ax.xaxis.set_major_locator(mdates.AutoDateLocator())
    plt.xticks(rotation=45, color='#9ca3af')
    plt.yticks(color='#9ca3af')
    ax.set_title(f"{field} comparison — last {hours}h", color='#f9fafb', fontsize=13)
    ax.set_xlabel("Time", color='#9ca3af')
    ax.set_ylabel(field, color='#9ca3af')
    ax.legend(facecolor='#1f2937', labelcolor='#d1d5db', edgecolor='#374151')
    ax.grid(True, color='#374151', linestyle='--', alpha=0.5)
    for spine in ax.spines.values():
        spine.set_edgecolor('#374151')

    plt.tight_layout()

    filename, img_base64, chart_url, view_url = build_image_response(fig, f"compare_{field}", uid)

    return [
        types.TextContent(
            type="text",
            text=json.dumps({
                "message": f"Device comparison chart for {field}",
                "download_url": chart_url,
                "view_url": view_url,
                "filename": filename
            })
        ),
        types.ImageContent(
            type="image",
            data=img_base64,
            mimeType="image/png"
        )
    ]

def process_get_available_fields(arguments: dict) -> types.TextContent:
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    # get distinct fields for this customer
    # DISTINCT means we only get each field name once
    # even though there are millions of rows
    cursor.execute(
        "SELECT DISTINCT field FROM device_fields WHERE uid = ? ORDER BY field",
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

def process_get_readings_chart(arguments: dict):
    conn   = sqlite3.connect(DB_PATH)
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

    field_str = "multi" if len(fields) > 1 else fields[0].replace('.', '_')
    filename, img_base64, chart_url, view_url = build_image_response(fig, f"chart_{field_str}", uid)
    
    return [
        types.TextContent(
            type="text",
            text=json.dumps({
                "message": f"Chart generated for {uid}",
                "download_url": chart_url,
                "view_url": view_url,
                "filename": filename
            })
        ),
        types.ImageContent(
            type="image",
            data=img_base64,
            mimeType="image/png"            
        )
    ]

def process_get_trigger_events(arguments: dict) -> types.TextContent:
    conn = get_db()
    cursor = conn.cursor()

    query  = """SELECT id, uid, device_id, trigger_type, trigger_time, 
                        start_time, end_time, duration, sample_rate, frequency,
                        rms_van, rms_vbn, rms_vcn, rms_ia, rms_ib, rms_ic
                FROM wave_log 
                WHERE uid = ?"""
    params = [arguments["uid"]]        

    # optional device filter
    if "device_id" in arguments:
        query += " AND device_id = ?"
        params.append(arguments["device_id"])

    # optional trigger type filter
    if "trigger_type" in arguments:
        query += " AND trigger_type = ?"
        params.append(arguments["trigger_type"])

    if "rms_min" in arguments:
        query += " AND (rms_van <= ? OR rms_vbn <= ? OR rms_vcn <= ?)"
        params.extend([arguments["rms_min"]] * 3)

    if "rms_max" in arguments:
        query += " AND (rms_van <= ? OR rms_vbn <= ? OR rms_vcn <= ?)"
        params.extend([arguments["rms_max"]] * 3)            

    # date filters
    query, params = apply_date_filters(query, params, arguments)

    query += " ORDER BY start_time DESC"
    query += f" LIMIT {arguments.get('limit', 20)}"

    cursor.execute(query, params)
    rows = cursor.fetchall()
    conn.close()

    if not rows:
        return [types.TextContent(
            type="text",
            text="No trigger events found for the specified criteria."
        )]
    
    # format results as readable text
    result = f"Found {len(rows)} trigger event(s):\n\n"
    for row in rows:
        result += f"Event ID: {row[0]}\n"
        result += f"  Device:       {row[2]}\n"
        result += f"  Trigger type: {row[3]}\n"
        result += f"  Trigger time: {row[4]}\n"
        result += f"  Start:        {row[5]}\n"
        result += f"  Duration:     {row[7]}ms\n"
        result += f"  Sample rate:  {row[8]} samples/cycle\n"
        result += f"  Frequency:    {row[9]}Hz\n"
        result += f"  RMS VAN/VBN/VCN: {row[10]}V / {row[11]}V / {row[12]}V\n"
        result += f"  RMS IA/IB/IC:    {row[13]}A / {row[14]}A / {row[15]}A\n"
        result += "\n"
        
    return [types.TextContent(type="text", text=result)]     

def process_get_pqevents(arguments: dict) -> types.TextContent:
    conn   = get_db()
    cursor = conn.cursor()

    query  = """SELECT id, uid, device_id, start_time, duration,
                        exception_type, exception_percent, pq_threshold
                FROM pq_log
                WHERE uid = ?"""
    params = [arguments["uid"]]

    if "device_id" in arguments:
        query += " AND device_id = ?"
        params.append(arguments["device_id"])

    if "exception_type" in arguments:
        query += " AND exception_type = ?"
        params.append(arguments["exception_type"])

    query, params = apply_date_filters(query, params, arguments)

    query += " ORDER BY start_time DESC"
    query += f" LIMIT {arguments.get('limit', 20)}"

    cursor.execute(query, params)
    rows = cursor.fetchall()
    conn.close()                            
        
    if not rows:
        return [types.TextContent(
            type="text",
            text="No PQ events found for the specified criteria."
        )]
    result = f"Found {len(rows)} PQ event(s):\n\n"
    for row in rows:
        result += f"Event ID: {row[0]}\n"
        result += f"  Device:            {row[2]}\n"
        result += f"  Start time:        {row[3]}\n"
        result += f"  Duration:          {row[4]}ms\n"
        result += f"  Exception type:    {row[5]}\n"
        result += f"  Exception percent: {row[6]}%\n"
        result += f"  PQ threshold:      {row[7]}\n"
        result += "\n"

    return [types.TextContent(type="text", text=result)]
 
def process_plot_waveform(arguments:dict):
    conn = get_db()
    cursor = conn.cursor()

    cursor.execute("""
        SELECT uid, device_id, trigger_type, trigger_time, start_time,
                duration, sample_rate, frequency,
                samples_van, samples_vbn, samples_vcn,
                samples_ia, samples_ib, samples_ic
        FROM wave_log WHERE id = ?
    """, [arguments["event_id"]])

    row = cursor.fetchone()
    conn.close()

    if not row:
        return [types.TextContent(
            type="text",
            text=f"No waveform event found with ID {arguments['event_id']}"
        )]
    
    uid, device_id, trigger_type, trigger_time, start_time, \
    duration, sample_rate, frequency,                        \
    s_van, s_vbn, s_vcn, s_ia, s_ib, s_ic = row

    # parse JSON sample arrays
    van = json.loads(s_van)
    vbn = json.loads(s_vbn)
    vcn = json.loads(s_vcn)
    ia = json.loads(s_ia)
    ib = json.loads(s_ib)
    ic = json.loads(s_ic)
    
    # build time axis in milliseconds
    # sample_rate = samples per cycle, frequency = cycles per second
    samples_per_ms = (sample_rate * frequency) / 1000
    time_axis = [i / samples_per_ms for i in range(len(van))]

    # find trigger point on time axis
    trigger_dt   = datetime.strptime(trigger_time, "%Y-%m-%d %H:%M:%S")
    start_dt     = datetime.strptime(start_time,   "%Y-%m-%d %H:%M:%S")
    trigger_ms   = (trigger_dt - start_dt).total_seconds() * 1000
    trigger_ms   = max(0, min(trigger_ms, time_axis[-1]))

    # build chart — two subplots, voltage on top, current on bottom
    fig = plt.figure(figsize=(14, 8))
    gs  = gridspec.GridSpec(2, 1, hspace=0.4)

    # voltage subplot
    ax1 = fig.add_subplot(gs[0])
    ax1.plot(time_axis, van, linewidth=1,   color="#2563eb", label="VAN")
    ax1.plot(time_axis, vbn, linewidth=1,   color="#dc2626", label="VBN")
    ax1.plot(time_axis, vcn, linewidth=1,   color="#16a34a", label="VCN")
    ax1.axvline(x=trigger_ms, color="orange", linewidth=1.5,
                linestyle="--", label=f"Trigger ({trigger_type})")
    ax1.set_title(f"Waveform Event {arguments['event_id']} — {device_id} — {start_time}",
                    fontsize=12, fontweight="bold")
    ax1.set_ylabel("Voltage (V)")
    ax1.legend(loc="upper right", fontsize=9)
    ax1.grid(True, alpha=0.3)

    # current subplot
    ax2 = fig.add_subplot(gs[1])
    ax2.plot(time_axis, ia, linewidth=1, color="#7c3aed", label="IA")
    ax2.plot(time_axis, ib, linewidth=1, color="#d97706", label="IB")
    ax2.plot(time_axis, ic, linewidth=1, color="#db2777", label="IC")
    ax2.axvline(x=trigger_ms, color="orange", linewidth=1.5,
                linestyle="--", label=f"Trigger ({trigger_type})")
    ax2.set_xlabel("Time (ms)")
    ax2.set_ylabel("Current (A)")
    ax2.legend(loc="upper right", fontsize=9)
    ax2.grid(True, alpha=0.3)

    filename, img_base64, chart_url, view_url = build_image_response(fig, "waveform", uid)

    return [
        types.TextContent(
            type="text",
            text = json.dumps({
                "message": f"Waveform chart for event {arguments['event_id']}",
                "trigger": f"{trigger_type} at {trigger_time}",
                "duration_ms": duration,
                "sample_rate": sample_rate,
                "frequency": frequency,
                "download_url": chart_url,
                "view_url": view_url,
                "filename": filename
            })
        ),
        types.ImageContent(
            type="image",
            data=img_base64,
            mimeType="image/png"
        )
    ]    

def process_analyze_harmonics(arguments:dict):    
    channel = arguments["channel"].lower()
    valid_channels = ["van", "vbn", "vcn", "ia", "ib", "ic"]

    if channel not in valid_channels:
        return [types.TextContent(
            type="text",
            text=f"Invalid channel '{channel}'. Valid channels are: {', '.join(valid_channels)}"
        )]
    
    conn   = get_db()
    cursor = conn.cursor()        

    cursor.execute(f"""
        SELECT uid, device_id, sample_rate, frequency, samples_{channel}
        FROM wave_log WHERE id = ?
    """, [arguments["event_id"]])

    row = cursor.fetchone()
    conn.close()

    if not row:
        return [types.TextContent(
            type="text",
            text=f"No waveform event found with ID {arguments['event_id']}"
        )]
    
    uid, device_id, sample_rate, frequency, samples_json = row
    samples = json.loads(samples_json)        

    # ─────────────────────────────────────
    # FFT analysis
    # ─────────────────────────────────────

    samples_array = np.array(samples)
    n             = len(samples_array)

    # run FFT and get magnitudes
    fft_result    = np.fft.fft(samples_array)
    fft_magnitude = np.abs(fft_result) / n

    # only need first half (positive frequencies)
    fft_magnitude = fft_magnitude[:n // 2] * 2

    # frequency resolution — how many Hz per FFT bin
    total_samples_per_sec = sample_rate * frequency
    freq_resolution       = total_samples_per_sec / n

    # find fundamental (60Hz) bin index
    fundamental_idx = int(frequency / freq_resolution)
    fundamental     = fft_magnitude[fundamental_idx]

    if fundamental < 0.001:
        return [types.TextContent(
            type="text",
            text="Could not identify fundamental frequency in the signal."
        )]

    # extract harmonics 2nd through 50th
    harmonics = []
    for h in range(2, 51):
        idx = int(h * frequency / freq_resolution)
        if idx < len(fft_magnitude):
            magnitude = fft_magnitude[idx]
            percent   = round((magnitude / fundamental) * 100, 2)
            harmonics.append({
                "harmonic": h,
                "frequency_hz": round(h * frequency, 1),
                "magnitude": round(float(magnitude), 4),
                "percent_of_fundamental": percent
            })

    # THD calculation
    thd = round(
        np.sqrt(sum((h["magnitude"] / fundamental) ** 2 for h in harmonics)) * 100, 2
    )

    # ─────────────────────────────────────
    # harmonic bar chart
    # ─────────────────────────────────────
    fig, ax = plt.subplots(figsize=(14, 6))

    harmonic_numbers = [h["harmonic"] for h in harmonics]
    percentages      = [h["percent_of_fundamental"] for h in harmonics]

    # color bars by significance
    colors = ["#dc2626" if p > 5 else "#d97706" if p > 2 else "#2563eb"
                for p in percentages]

    bars = ax.bar(harmonic_numbers, percentages, color=colors, width=0.7)

    # add value labels on significant bars
    for bar, pct in zip(bars, percentages):
        if pct > 1:
            ax.text(bar.get_x() + bar.get_width() / 2,
                    bar.get_height() + 0.1,
                    f"{pct:.1f}%",
                    ha="center", va="bottom", fontsize=8)

    ax.set_title(
        f"Harmonic Analysis — {channel.upper()} — Event {arguments['event_id']}\n"
        f"THD = {thd}% | Fundamental = {round(float(fundamental), 2)} | "
        f"{device_id} | {frequency}Hz",
        fontsize=12, fontweight="bold"
    )
    ax.set_xlabel("Harmonic Number")
    ax.set_ylabel("% of Fundamental")
    ax.set_xticks(harmonic_numbers[::2])  # every other harmonic to avoid crowding
    ax.grid(True, alpha=0.3, axis="y")

    # legend for color coding
    legend_elements = [
        Patch(facecolor="#dc2626", label="> 5% (significant)"),
        Patch(facecolor="#d97706", label="2-5% (moderate)"),
        Patch(facecolor="#2563eb", label="< 2% (minor)")
    ]
    ax.legend(handles=legend_elements, loc="upper right", fontsize=9)

    filename, img_base64, chart_url, view_url = build_image_response(fig, "harmonics", uid)

    # build text summary of significant harmonics
    significant = [h for h in harmonics if h["percent_of_fundamental"] > 2]

    return [
        types.TextContent(
            type="text", 
            text=json.dumps({
                "message": f"Harmonic analysis for {channel.upper()} on event {arguments['event_id']}",
                "thd": thd,
                "fundamental": round(float(fundamental), 2),
                "significant_harmonics": significant,
                "download_url": chart_url,
                "view_url": view_url,
                "filename": filename
            })
        ),
        types.ImageContent(
            type="image",
            data=img_base64,
            mimeType="image/png"
        )
    ]

def process_compare_pqevents(arguments:dict):
    conn   = get_db()
    cursor = conn.cursor()
 
    results = []
    for event_id in [arguments["event_id_1"], arguments["event_id_2"]]:
        cursor.execute("""
            SELECT id, uid, device_id, start_time, duration,
                    exception_type, exception_percent, pq_threshold
            FROM pq_log WHERE id = ?
        """, [event_id])
        row = cursor.fetchone()
        if not row:
            conn.close()
            return [types.TextContent(
                type="text",
                text=f"No PQ event found with ID {event_id}"
            )]
        results.append(row)

    conn.close()

    e1, e2 = results
    # build comparison chart
    fig, axes = plt.subplots(1, 2, figsize=(14, 6))

    for ax, event, label in zip(axes, [e1, e2], ["Event 1", "Event 2"]):
        categories = ["Duration (ms)", "Exception %", "Threshold"]
        values     = [event[4], event[6], event[7] * 100]
        colors     = ["#2563eb", "#dc2626", "#16a34a"]

        bars = ax.bar(categories, values, color=colors, width=0.5)

        # value labels on bars
        for bar, val in zip(bars, values):
            ax.text(bar.get_x() + bar.get_width() / 2,
                    bar.get_height() + 0.5,
                    f"{val:.1f}",
                    ha="center", va="bottom", fontsize=10)

        ax.set_title(
            f"{label} — ID {event[0]}\n"
            f"{event[5]} | {event[2]} | {event[3]}",
            fontsize=11, fontweight="bold"
        )
        ax.set_ylabel("Value")
        ax.grid(True, alpha=0.3, axis="y")

    plt.suptitle("PQ Event Comparison", fontsize=13, fontweight="bold")
    plt.tight_layout()

    filename, img_base64, chart_url, view_url = build_image_response(fig, "pq_compare", e1[1])

    return [
        types.TextContent(
            type="text", 
            text=json.dumps({
                "message": f"PQ comparison between event {e1[0]} and event {e2[0]}",
                "event_1": {"id": e1[0], "type": e1[5], "duration_ms": e1[4], "exception_percent": e1[6]},
                "event_2": {"id": e2[0], "type": e2[5], "duration_ms": e2[4], "exception_percent": e2[6]},
                "download_url": chart_url,
                "download_url": chart_url,
                "view_url": view_url,
                "filename": filename
            })
        ),
        types.ImageContent(
            type="image",
            data=img_base64,
            mimeType="image/png"
        )
    ]    

def process_detect_anomalies(arguments):
    conn = get_db()
    cursor = conn.cursor()

    uid       = arguments["uid"]
    device_id = arguments.get("device_id")

    # default to current month
    now        = datetime.now()
    date_from  = arguments.get("date_from", now.strftime("%Y-%m-01 00:00:00"))
    date_to    = arguments.get("date_to",   now.strftime("%Y-%m-%d 23:59:59"))

    if len(date_from) == 10:
        date_from += " 00:00:00"
    if len(date_to) == 10:
        date_to += " 23:59:59"

    # base filter
    base_filter = "uid = ? AND timestamp >= ? AND timestamp <= ?"
    base_params = [uid, date_from, date_to]

    if device_id:
        base_filter += " AND device_id = ?"
        base_params.append(device_id)

    anomalies = {}

    # ─────────────────────────────────────────
    # 1. Voltage out of range (108V - 132V)
    # ─────────────────────────────────────────
    voltage_anomalies = []
    for phase in ["readings.voltage.an", "readings.voltage.bn", "readings.voltage.cn"]:
        cursor.execute(f"""
            SELECT COUNT(*), MIN(value), MAX(value)
            FROM histlog
            WHERE {base_filter} AND field = ? AND (value < 108 OR value > 132)
        """, base_params + [phase])
        row = cursor.fetchone()
        if row and row[0] > 0:
            voltage_anomalies.append({
                "phase": phase,
                "count": row[0],
                "min": round(row[1], 2),
                "max": round(row[2], 2)
            })

    if voltage_anomalies:
        anomalies["voltage_out_of_range"] = voltage_anomalies

    # ─────────────────────────────────────────
    # 2. Current spikes (> 3 standard deviations from mean)
    # ─────────────────────────────────────────
    current_anomalies = []
    for phase in ["readings.current.a", "readings.current.b", "readings.current.c"]:
        # get mean and std
        cursor.execute(f"""
            SELECT AVG(value), 
                   SQRT(AVG(value * value) - AVG(value) * AVG(value))
            FROM histlog
            WHERE {base_filter} AND field = ?
        """, base_params + [phase])
        stats = cursor.fetchone()

        if stats and stats[0] is not None:
            mean = stats[0]
            std  = stats[1] or 0
            threshold = mean + (3 * std)

            cursor.execute(f"""
                SELECT COUNT(*), MAX(value)
                FROM histlog
                WHERE {base_filter} AND field = ? AND value > ?
            """, base_params + [phase, threshold])
            spikes = cursor.fetchone()

            if spikes and spikes[0] > 0:
                current_anomalies.append({
                    "phase": phase,
                    "spike_count": spikes[0],
                    "max_spike": round(spikes[1], 2),
                    "normal_avg": round(mean, 2),
                    "threshold": round(threshold, 2)
                })

    if current_anomalies:
        anomalies["current_spikes"] = current_anomalies

    # ─────────────────────────────────────────
    # 3. Power factor decline
    # ─────────────────────────────────────────
    pf_anomalies = []
    for phase in ["readings.powerfactor.a", "readings.powerfactor.b", "readings.powerfactor.c"]:
        # get average PF
        cursor.execute(f"""
            SELECT AVG(value), MIN(value)
            FROM histlog
            WHERE {base_filter} AND field = ?
        """, base_params + [phase])
        pf = cursor.fetchone()

        if pf and pf[0] is not None:
            avg_pf = pf[0]
            min_pf = pf[1]

            # check for low average PF
            if avg_pf < 0.90:
                pf_anomalies.append({
                    "phase": phase,
                    "avg_power_factor": round(avg_pf, 4),
                    "min_power_factor": round(min_pf, 4),
                    "issue": "average below 0.90"
                })

            # check for declining trend — compare first half vs second half
            mid_date = datetime.strptime(date_from, "%Y-%m-%d %H:%M:%S") + \
                       (datetime.strptime(date_to, "%Y-%m-%d %H:%M:%S") - \
                        datetime.strptime(date_from, "%Y-%m-%d %H:%M:%S")) / 2

            cursor.execute(f"""
                SELECT AVG(value) FROM histlog
                WHERE {base_filter} AND field = ? AND timestamp <= ?
            """, base_params + [phase, mid_date.strftime("%Y-%m-%d %H:%M:%S")])
            first_half = cursor.fetchone()[0]

            cursor.execute(f"""
                SELECT AVG(value) FROM histlog
                WHERE {base_filter} AND field = ? AND timestamp > ?
            """, base_params + [phase, mid_date.strftime("%Y-%m-%d %H:%M:%S")])
            second_half = cursor.fetchone()[0]

            if first_half and second_half:
                decline = first_half - second_half
                if decline > 0.05:  # more than 5% decline
                    pf_anomalies.append({
                        "phase": phase,
                        "trend": "declining",
                        "first_half_avg": round(first_half, 4),
                        "second_half_avg": round(second_half, 4),
                        "decline": round(decline, 4)
                    })

    if pf_anomalies:
        anomalies["power_factor_issues"] = pf_anomalies

    conn.close()

    # ─────────────────────────────────────────
    # Build result
    # ─────────────────────────────────────────
    if not anomalies:
        return [types.TextContent(
            type="text",
            text=f"No anomalies detected for {uid} between {date_from} and {date_to}. All readings are within normal ranges."
        )]

    return [types.TextContent(
        type="text",
        text=json.dumps({
            "uid": uid,
            "period": f"{date_from} to {date_to}",
            "anomalies_found": len(anomalies),
            "anomalies": anomalies
        })
    )]
        
def process_genreport(arguments):
    uid       = arguments["uid"]
    device_id = arguments.get("device_id")
    date_from = arguments["date_from"]
    date_to   = arguments["date_to"]

    if len(date_from) == 10:
        date_from += " 00:00:00"
    if len(date_to) == 10:
        date_to += " 23:59:59"

    conn   = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    base_filter = "uid = ? AND timestamp >= ? AND timestamp <= ? AND measurement = 'load_short'"
    base_params = [uid, date_from, date_to]

    if device_id:
        base_filter += " AND device_id = ?"
        base_params.append(device_id)

    os.makedirs("downloads", exist_ok=True)
    ts       = datetime.now().strftime("%Y%m%d_%H%M%S")
    filename = f"report_{uid}_{ts}.csv"
    filepath = f"downloads/{filename}"

    with open(filepath, "w", newline="") as f:
        writer = csv.writer(f)

        # ─────────────────────────────────────
        # Section 1 — Channel summary
        # ─────────────────────────────────────
        writer.writerow(["CHANNEL SUMMARY"])
        writer.writerow([f"Period: {date_from} to {date_to}"])
        writer.writerow([])
        writer.writerow(["Field", "Min", "Max", "Average", "Count"])

        cursor.execute(f"""
            SELECT field, MIN(value), MAX(value), AVG(value), COUNT(*)
            FROM histlog
            WHERE {base_filter}
            GROUP BY field
            ORDER BY field
        """, base_params)

        for row in cursor.fetchall():
            writer.writerow([
                row[0],
                round(row[1], 4),
                round(row[2], 4),
                round(row[3], 4),
                row[4]
            ])

        # ─────────────────────────────────────
        # Section 2 — Anomaly summary
        # ─────────────────────────────────────
        writer.writerow([])
        writer.writerow(["ANOMALY SUMMARY"])
        writer.writerow([])
        writer.writerow(["Type", "Field", "Details"])

        # voltage out of range
        for phase in ["readings.voltage.an", "readings.voltage.bn", "readings.voltage.cn"]:
            cursor.execute(f"""
                SELECT COUNT(*), MIN(value), MAX(value)
                FROM histlog
                WHERE {base_filter} AND field = ? AND (value < 108 OR value > 132)
            """, base_params + [phase])
            row = cursor.fetchone()
            if row and row[0] > 0:
                writer.writerow(["Voltage out of range", phase, 
                    f"{row[0]} readings | min: {round(row[1],2)}V | max: {round(row[2],2)}V"])

        # low power factor
        for phase in ["readings.powerfactor.a", "readings.powerfactor.b", "readings.powerfactor.c"]:
            cursor.execute(f"""
                SELECT AVG(value), MIN(value), COUNT(*)
                FROM histlog
                WHERE {base_filter} AND field = ? AND value < 0.90
            """, base_params + [phase])
            row = cursor.fetchone()
            if row and row[2] > 0:
                writer.writerow(["Low power factor", phase,
                    f"{row[2]} readings below 0.90 | avg: {round(row[0],4)} | min: {round(row[1],4)}"])

        # current spikes
        for phase in ["readings.current.a", "readings.current.b", "readings.current.c"]:
            cursor.execute(f"""
                SELECT AVG(value), SQRT(AVG(value*value) - AVG(value)*AVG(value))
                FROM histlog WHERE {base_filter} AND field = ?
            """, base_params + [phase])
            stats = cursor.fetchone()
            if stats and stats[0]:
                threshold = stats[0] + (3 * (stats[1] or 0))
                cursor.execute(f"""
                    SELECT COUNT(*), MAX(value) FROM histlog
                    WHERE {base_filter} AND field = ? AND value > ?
                """, base_params + [phase, threshold])
                spikes = cursor.fetchone()
                if spikes and spikes[0] > 0:
                    writer.writerow(["Current spike", phase,
                        f"{spikes[0]} spikes | max: {round(spikes[1],2)}A | threshold: {round(threshold,2)}A"])

        # ─────────────────────────────────────
        # Section 3 — PQ events
        # ─────────────────────────────────────
        writer.writerow([])
        writer.writerow(["PQ EVENTS"])
        writer.writerow([])
        writer.writerow(["ID", "Device", "Start Time", "Duration (ms)", "Exception Type", "Exception %", "Threshold"])

        pq_filter = "uid = ? AND start_time >= ? AND start_time <= ?"
        pq_params = [uid, date_from, date_to]
        if device_id:
            pq_filter += " AND device_id = ?"
            pq_params.append(device_id)

        cursor.execute(f"""
            SELECT id, device_id, start_time, duration, exception_type, exception_percent, pq_threshold
            FROM pq_log
            WHERE {pq_filter}
            ORDER BY start_time
        """, pq_params)

        pq_rows = cursor.fetchall()
        if pq_rows:
            for row in pq_rows:
                writer.writerow(list(row))
        else:
            writer.writerow(["No PQ events in this period"])

        # ─────────────────────────────────────
        # Section 4 — Waveform events
        # ─────────────────────────────────────
        writer.writerow([])
        writer.writerow(["WAVEFORM EVENTS"])
        writer.writerow([])
        writer.writerow(["ID", "Device", "Trigger Type", "Trigger Time", "Duration (ms)", "Sample Rate", 
                         "RMS VAN", "RMS VBN", "RMS VCN", "RMS IA", "RMS IB", "RMS IC"])

        wave_filter = "uid = ? AND start_time >= ? AND start_time <= ?"
        wave_params = [uid, date_from, date_to]
        if device_id:
            wave_filter += " AND device_id = ?"
            wave_params.append(device_id)

        cursor.execute(f"""
            SELECT id, device_id, trigger_type, trigger_time, duration, sample_rate,
                   rms_van, rms_vbn, rms_vcn, rms_ia, rms_ib, rms_ic
            FROM wave_log
            WHERE {wave_filter}
            ORDER BY start_time
        """, wave_params)

        wave_rows = cursor.fetchall()
        if wave_rows:
            for row in wave_rows:
                writer.writerow(list(row))
        else:
            writer.writerow(["No waveform events in this period"])

    conn.close()

    report_url = f"http://localhost:8000/reports/{filename}"
    log_msg(f"Report generated: {filepath}")

    return [types.TextContent(
        type="text",
        text=json.dumps({
            "message": f"Report generated for {uid} from {date_from} to {date_to}",
            "filename": filename,
            "download_url": report_url,
            "sections": ["Channel summary", "Anomaly summary", "PQ events", "Waveform events"]
        })
    )]

def get_db():
    """Get a database connection"""
    return sqlite3.connect(DB_PATH)

def apply_date_filters(query, params, arguments):
    """Add date filters to a query — reused across multiple tools"""
    if "date_from" in arguments:
        date_from = arguments["date_from"]
        if len(date_from) == 10:
            date_from += " 00:00:00"
        query += " AND start_time >= ?"
        params.append(date_from)
    if "date_to" in arguments:
        date_to = arguments["date_to"]
        if len(date_to) == 10:
            date_to += " 23:59:59"
        query += " AND start_time <= ?"
        params.append(date_to)
    return query, params

def build_image_response(fig, filename_prefix, uid): 
    """Save chart to file and encode as base64 — reused by all chart tools"""
    os.makedirs("downloads", exist_ok=True)
    ts       = datetime.now().strftime("%Y%m%d_%H%M%S")
    filename = f"{filename_prefix}_{uid}_{ts}.png"
    filepath = f"downloads/{filename}"

    plt.savefig(filepath, dpi=150, bbox_inches="tight")

    # also encode as base64 for inline display
    buf = io.BytesIO()
    plt.savefig(buf, format="png", dpi=150, bbox_inches="tight")
    buf.seek(0)
    img_base64 = base64.b64encode(buf.read()).decode("utf-8")
    plt.close()

    # local url - swap for S3 URL in production
    chart_url = f"http://localhost:8000/charts/{filename}"
    view_url  = f"http://localhost:8000/charts/{filename}/view"
   
    return filename, img_base64, chart_url, view_url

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
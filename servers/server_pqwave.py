import sqlite3
import json
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import matplotlib.gridspec as gridspec
import base64
import io
import os
import logging
from datetime import datetime
from mcp.server import Server
from mcp.server.stdio import stdio_server
from mcp import types

# create downloads folder if it doesn't exist
os.makedirs("downloads", exist_ok=True)
os.makedirs("logs", exist_ok=True)
logging.basicConfig(
    filename="logs/server_pqwave.log",
    level=logging.DEBUG,
    format="%(asctime)s %(message)s"
)

# npx @modelcontextprotocol/inspector python server_db.py
server = Server("pq-wave")

@server.list_tools()
async def list_tools():
    return [
        types.Tool(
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
                        "description": "Customer UID e.g. u001"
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
                    }                    
                },
                "required": ["uid"]
            }
        ),
        types.Tool(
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
                    }
                },
                "required": ["event_id"]
            }
        ),
        types.Tool(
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
                    }
                },
                "required": ["event_id", "channel"]
            }
        ),
        types.Tool(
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
                        "description": "Customer UID e.g. u001"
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
                    }
                },
                "required": ["uid"]
            }
        ),
        types.Tool(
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
                    }
                },
                "required": ["event_id_1", "event_id_2"]
            }
        )
    ]

@server.call_tool()
async def call_tool(name: str, arguments: dict):
    log_msg(f"Tool called: {name}")
    log_msg(f"Arguments: {json.dumps(arguments, indent=2)}")    

    if name == "get_trigger_events":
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
    
    elif name == "plot_waveform":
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

        filename, img_base64 = build_image_response(fig, "waveform", uid)

        return [
            types.TextContent(
                type="text",
                text=f"Waveform chart for event {arguments['event_id']}.\n"
                     f"Trigger: {trigger_type} at {trigger_time}\n"
                     f"Duration: {duration}ms | Sample rate: {sample_rate} samples/cycle | {frequency}Hz\n"
                     f"Saved as {filename}"
            ),
            types.ImageContent(
                type="image",
                data=img_base64,
                mimeType="image/png"
            )
        ]
    # analyze harmonics
    elif name == "anayze_harmonics":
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
        from matplotlib.patches import Patch
        legend_elements = [
            Patch(facecolor="#dc2626", label="> 5% (significant)"),
            Patch(facecolor="#d97706", label="2-5% (moderate)"),
            Patch(facecolor="#2563eb", label="< 2% (minor)")
        ]
        ax.legend(handles=legend_elements, loc="upper right", fontsize=9)

        filename, img_base64 = build_image_response(fig, "harmonics", uid)

        # build text summary of significant harmonics
        significant = [h for h in harmonics if h["percent_of_fundamental"] > 2]
        summary     = f"Harmonic analysis for {channel.upper()} on event {arguments['event_id']}:\n\n"
        summary    += f"THD: {thd}%\n"
        summary    += f"Fundamental ({frequency}Hz): {round(float(fundamental), 2)}\n\n"

        if significant:
            summary += "Significant harmonics (> 2% of fundamental):\n"
            for h in significant:
                summary += f"  {h['harmonic']}th ({h['frequency_hz']}Hz): {h['percent_of_fundamental']}%\n"
        else:
            summary += "No significant harmonics detected (all below 2% of fundamental).\n"

        summary += f"\nChart saved as {filename}"

        return [
            types.TextContent(type="text", text=summary),
            types.ImageContent(
                type="image",
                data=img_base64,
                mimeType="image/png"
            )
        ]
    # get_pq_events
    elif name == "get_pq_events":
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
    # compare_pq_evnets
    elif name == "compare_pq_events":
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

        filename, img_base64 = build_image_response(fig, "pq_compare", e1[1])

        # text comparison
        result  = f"PQ Event Comparison:\n\n"
        result += f"{'Field':<20} {'Event ' + str(e1[0]):<25} {'Event ' + str(e2[0]):<25}\n"
        result += f"{'-' * 70}\n"
        result += f"{'Device':<20} {e1[2]:<25} {e2[2]:<25}\n"
        result += f"{'Start time':<20} {e1[3]:<25} {e2[3]:<25}\n"
        result += f"{'Duration (ms)':<20} {str(e1[4]):<25} {str(e2[4]):<25}\n"
        result += f"{'Exception type':<20} {e1[5]:<25} {e2[5]:<25}\n"
        result += f"{'Exception %':<20} {str(e1[6]):<25} {str(e2[6]):<25}\n"
        result += f"{'PQ threshold':<20} {str(e1[7]):<25} {str(e2[7]):<25}\n"
        result += f"\nChart saved as {filename}"

        return [
            types.TextContent(type="text", text=result),
            types.ImageContent(
                type="image",
                data=img_base64,
                mimeType="image/png"
            )
        ]                




def get_db():
    """Get a database connection"""
    return sqlite3.connect("db/readings.db")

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
    filename = f"downloads/{filename_prefix}_{uid}_{ts}.png"
    plt.savefig(filename, dpi=150, bbox_inches="tight")

    buf = io.BytesIO()
    plt.savefig(buf, format="png", dpi=150, bbox_inches="tight")
    buf.seek(0)
    img_base64 = base64.b64encode(buf.read()).decode("utf-8")
    plt.close()

    return filename, img_base64

def log_msg(msg: str):
    logging.debug(msg)

async def main():
    async with stdio_server() as (read_stream, write_stream):
        await server.run(read_stream, write_stream, server.create_initialization_options())

if __name__ == "__main__":
    import asyncio
    asyncio.run(main())    

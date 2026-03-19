import json
from datetime import datetime
from openai import OpenAI
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
import os
import sys
import user
import logging
from dotenv import load_dotenv

load_dotenv()

USE_OPENAI = os.getenv("USE_OPENAI", "false").lower() == "true"
if USE_OPENAI:
    #MODEL_NAME="gpt-4.1"
    MODEL_NAME=os.getenv("OPENAI_MODEL", "gpt-4o-mini")
else:
    MODEL_NAME=os.getenv("OLLAMA_MODEL", "qwen2:7b")

SYSTEM_PROMPT=f"""You are a helpful customer service assistant for an energy company.
        You help customers query their electrical readings and understand their energy usage.
        You can also search internal documentation to answer questions about services and policies.

        Today's date is {datetime.now().strftime('%Y-%m-%d')}.

        The customer's UID is {user.UserSet.CURRENT_USER_UID}. Always use this automatically. Never ask the customer for it and never mention it.

        When a customer asks about their readings:
        - Always call get_available_fields first to confirm valid field names before querying.
        - When a customer asks about a specific reading type without specifying a channel ask which phase or channel they want before querying.
        - When a customer asks about documentation, how something works or need help use search_docs
        - Never guess dates, use today's date as reference for relative dates like 'yesterday' or 'last week'
        - If no data is found, let the customer know politely      

        When a customer asks about waveform events, power disturbances, sags or swells:
        - Always call get_trigger_events first to get a list of events and their IDs
        - Use the event ID from results when calling plot_waveform or analyze_harmonics
        - Ask the customer which event they want to plot or analyze if there are multiple

        When a customer asks about power quality, THD, or harmonics:
        - Call get_trigger_events first to find relevant events
        - Then call analyze_harmonics with the event ID and channel
        - Ask which channel they want analyzed if not specified (van, vbn, vcn, ia, ib, ic)

        When a customer asks about PQ events, voltage sags/swells, or power quality logs:
        - Use get_pq_events to retrieve events
        - Use compare_pq_events when they want to compare two specific events

        When a customer asks to see a graph, chart, or plot of their readings:
        - Use get_readings_chart
        - Always ask which field/channel they want before generating a chart if not specified.
        
        Be friendly, concise and professional."""

os.makedirs("downloads", exist_ok=True)
# logging.basicConfig(
#     filename="logs/chatlog.log",
#     level=logging.DEBUG,
#     format="%(asctime)s %(message)s"
# )
# in mcp_client.py
os.makedirs("logs", exist_ok=True)
chat_logger = logging.getLogger("chat")
chat_logger.setLevel(logging.DEBUG)

handler = logging.FileHandler("logs/chatlog.log")
handler.setFormatter(logging.Formatter("%(asctime)s %(message)s"))
chat_logger.addHandler(handler)

# prevent it from propagating to root logger
chat_logger.propagate = False

def get_current_datetime() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")

LOCAL_TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "get_current_datetime",
            "description": """Get the current date and time.
            Always call this first when the user references relative time.
            like 'last Tuesday', 'yesterday', 'this month', 'last week' etc.
            Never guess the date.""",
            "parameters": {"type": "object", "properties": {}}
        }
    }
]

class EnergyMCPClient:
    def __init__(self, model=MODEL_NAME):
        self.model = model

        if USE_OPENAI:
            self.client = OpenAI(
                api_key=os.getenv("OPENAI_API_KEY")
            )            
        else:
            self.client = OpenAI(
                base_url="http://localhost:11434/v1",
                api_key="ollama"
            )

        self.db_session = None
        self.rag_session = None
        self.pqwave_session = None
        self.all_tools = []
        self.db_tool_names = []
        self.rag_tool_names = []
        self.pqwave_tool_names = []
        self._pending_chart = None
        self.total_tokens = 0
        self.total_cost = 0.0

    async def initialize(self):
        db_server_params = StdioServerParameters(
            command=sys.executable,  # uses the same Python that's running app.py
            args=["servers/server_db.py"]
        )
        rag_server_params = StdioServerParameters(
            command=sys.executable,  # uses the same Python that's running app.py
            args=["servers/server_rag.py"]
        )
        pqwave_server_params = StdioServerParameters(
            command=sys.executable,
            args=["servers/server_pqwave.py"]
        )                

        self._db_cm = stdio_client(db_server_params)
        self._rag_cm = stdio_client(rag_server_params)
        self._pqwave_cm = stdio_client(pqwave_server_params)
        
        self._db_streams = await self._db_cm.__aenter__()
        self._rag_streams = await self._rag_cm.__aenter__()
        self._pqwave_streams = await self._pqwave_cm.__aenter__()

        read1, write1 = self._db_streams
        read2, write2 = self._rag_streams
        read3, write3 = self._pqwave_streams

        self._db_session_cm = ClientSession(read1, write1)
        self._rag_session_cm = ClientSession(read2, write2)
        self._pqwave_session_cm = ClientSession(read3, write3)

        self.db_session = await self._db_session_cm.__aenter__()
        self.rag_session = await self._rag_session_cm.__aenter__()
        self.pqwave_session = await self._pqwave_session_cm.__aenter__()

        await self.db_session.initialize()
        await self.rag_session.initialize()
        await self.pqwave_session.initialize()

        db_tools = await self.db_session.list_tools()
        rag_tools = await self.rag_session.list_tools()
        pqwave_tools = await self.pqwave_session.list_tools()

        # Add tool name properties
        self.db_tool_names = [t.name for t in db_tools.tools]
        self.rag_tool_names = [t.name for t in rag_tools.tools]
        self.pqwave_tool_names = [t.name for t in pqwave_tools.tools]

        self.all_tools = LOCAL_TOOLS + self._build_tools(db_tools) + self._build_tools(rag_tools) + self._build_tools(pqwave_tools)

        print(f"Loaded {len(self.all_tools)} tools total:")
        for t in self.all_tools:
            print(f"  - {t['function']['name']}")
        print()

    def _build_tools(self, tools_result):
        return [
            {
                "type": "function",
                "function": {
                    "name": t.name,
                    "description": t.description,
                    "parameters": t.inputSchema
                }
            }
            for t in tools_result.tools
        ]

    async def chat(self, message, history=[]):
        messages = self._build_messages(message, history)
        messages, response = await self._run_tool_loop(messages)
        log_response(response)
        return response.choices[0].message.content

    async def stream_chat(self, message, history=[]):
        messages = self._build_messages(message, history)

        # yield tool status messages during tool loop
        # we need a modified version of _run_rool_loop that yields
        response = self.client.chat.completions.create(
            model=self.model,
            messages=messages,
            tools=self.all_tools
        )
        
        # track tool loop calls
        if response.usage:
            self._track_usage(response.usage)

        while response.choices[0].finish_reason == "tool_calls":
            tool_calls = response.choices[0].message.tool_calls
            
            ##############################################
            ##############################################
            ##############################################
            #messages.append(response.choices[0].message)
            ##############################################
            ##############################################
            messages.append({
                "role": "assistant",
                "content": response.choices[0].message.content or "",
                "tool_calls": response.choices[0].message.tool_calls
            })

            for tool_call in tool_calls:
                tool_name = tool_call.function.name
                tool_args = json.loads(tool_call.function.arguments)

                yield f"🔧 Calling {tool_name}..."

                result = await self._execute_tool(tool_name, tool_args)
                    
                messages.append({
                    "role": "tool",
                    "tool_call_id": tool_call.id,
                    "content": result or ""
                })

            print(f"  Sending {len(messages)} messages to API")
            for i, m in enumerate(messages):
                if isinstance(m, dict):
                    print(f"    [{i}] role={m.get('role')} content={str(m.get('content'))[:50] if m.get('content') else 'NULL'}")
                else:
                    print(f"    [{i}] type={type(m)} value={str(m)[:50]}")

            response = self.client.chat.completions.create(
                model=self.model,
                messages=messages,
                tools=self.all_tools
            )
            
            log_response(response)

        # track each tool loop call
        if response.usage:
            self._track_usage(response.usage)

        # stream final response
        stream = self.client.chat.completions.create(
            model=self.model,
            messages=messages,
            stream=True,
            stream_options={"include_usage": True}
        )

        partial = ""
        last_chunk = None
        for chunk in stream:
            if not chunk.choices:
                last_chunk = chunk
                continue
            delta = chunk.choices[0].delta.content
            if delta:
                partial += delta
                yield partial
            last_chunk = chunk

        # usage is on the last chunk
        if last_chunk and last_chunk.usage:
            self._track_usage(last_chunk.usage)   
            logging.debug(f"Stream tokens: {last_chunk.usage.total_tokens}")

            # yield chart after text response if one was generated
            if self._pending_chart:
                yield self._pending_chart
                self._pending_chart = None 
    
    def _build_messages(self, message, history, max_history=10):

        # print(f"History length: {len(history)}")
        # for i, item in enumerate(history):
        #     if isinstance(item, dict):
        #         print(f"  item {i}: {str(item.get('content', ''))[:100]}")
        #     else:
        #         print(f"  item {i}: {str(item)[:100]}")

        messages = [{"role": "system", "content": SYSTEM_PROMPT}]
        
        recent_history = history[-max_history:]
        
        for item in recent_history:
            if isinstance(item, list):
                # Gradio format - list of dicts with 'text' key
                for msg in item:
                    if isinstance(msg, dict) and "text" in msg:
                        content = strip_messages(msg["text"])
                        # figure out role from position in history
                        idx = recent_history.index(item)
                        role = "user" if idx % 2 == 0 else "assistant"
                        messages.append({"role": role, "content": content})
            elif isinstance(item, dict):
                content = strip_messages(item.get("content", ""))
                messages.append({"role": item["role"], "content": content})
            else:
                human, assistant = item
                messages.append({"role": "user", "content": strip_messages(human)})
                messages.append({"role": "assistant", "content": strip_messages(assistant)})
        
        messages.append({"role": "user", "content": message})
        return messages

    async def _run_tool_loop(self, messages):
        response = self.client.chat.completions.create(
            model=self.model,
            messages=messages,
            tools=self.all_tools
        )

        while response.choices[0].finish_reason == "tool_calls":
            tool_calls = response.choices[0].message.tool_calls
            messages.append(response.choices[0].message)

            for tool_call in tool_calls:
                tool_name = tool_call.function.name
                tool_args = json.loads(tool_call.function.arguments)

                print(f"  [calling tool: {tool_name} with {tool_args}]")

                result = await self._execute_tool(tool_name, tool_args)

                messages.append({
                    "role": "tool",
                    "tool_call_id": tool_call.id,
                    "content": result or ""
                })

            response = self.client.chat.completions.create(
                model=self.model,
                messages=messages,
                tools=self.all_tools
            )

            # track tokens after each call inside the loop
            if response.usage:
                self._track_usage(response.usage)

        # track final response too
        if response.usage:
            self._track_usage(response.usage)            

        return messages, response

    async def _execute_tool(self, tool_name: str, tool_args: dict) -> str:
        if tool_name == "get_current_datetime":
            return get_current_datetime()
        elif tool_name in self.db_tool_names:
            tool_result = await self.db_session.call_tool(tool_name, tool_args)
            #result = tool_result.content[0].text
            result = ""
            for content in tool_result.content:
                if content.type == "text":
                    result = content.text
                elif content.type == "image":
                    self._pending_chart = f"![chart](data:image/png;base64,{content.data})"

            print(f"  [pqwave result: '{result[:50] if result else None}']")                    
            return result            
        elif tool_name in self.rag_tool_names:
            tool_result = await self.rag_session.call_tool(tool_name, tool_args)
            return tool_result.content[0].text

    def _track_usage(self, usage):
        self.total_tokens += usage.total_tokens
        if USE_OPENAI:
            cost = (usage.prompt_tokens * 0.00000015) + (usage.completion_tokens * 0.0000006)
            self.total_cost += cost
            print(f"  [tokens: {usage.total_tokens} | cost: ${cost:.6f} | total: ${self.total_cost:.4f}]")
        else:
            print(f"  [tokens: {usage.total_tokens}]")

def strip_messages(content: str) -> str:
    if not isinstance(content, str):
        content = str(content)
    if "data:image/png;base64," in content:
        print("  [stripped base64 from history]")
        return "[chart was displayed]"
    if len(content) > 10000:
        print(f"  [stripped large content: {len(content)} chars]")
        return "[large content removed]"
    return content

# log what the model decided to do
def log_response(response):
    choice = response.choices[0]
    if choice.finish_reason == "tool_calls":
        for tool_call in choice.message.tool_calls:
            chat_logger.debug(f"Model calling tool: {tool_call.function.name}")
            chat_logger.debug(f"Arguments: {tool_call.function.arguments}")
    else:
        chat_logger.debug(f"Model response: {choice.message.content}")
    if response.usage:
        chat_logger.debug(f"Tokens: {response.usage.total_tokens}")
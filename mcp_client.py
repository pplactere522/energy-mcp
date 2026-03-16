import json
from datetime import datetime
from openai import OpenAI
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
import os

OPENAI_API_KEY = os.getenv("OPENAI_API_KEY")

MODEL_NAME="qwen2:7b"
#MODEL_NAME="gpt-4.1"

# simulate a logged in user — in production this comes from your website's auth session
CURRENT_USER_UID = "u001"

SYSTEM_PROMPT=f"""You are a helpful customer service assistant for an energy company.
        You help customers query their electrical readings and understand their energy usage.
        You can also search internal documentation to answer questions about services and policies.

        Today's date is {datetime.now().strftime('%Y-%m-%d')}.

        The customer's UID is {CURRENT_USER_UID}. Always use this automatically. Never ask the customer for it and never mention it.

        When a customer asks about their readings:
        - Always call get_available_fields first to confirm valid field names before querying.
        - When a customer asks about a specific reading type without specifying a channel ask which phase or channel they want before querying.
        - When a customer asks about documentation, how something works or need help use search_docs
        - Never guess dates, use today's date as reference for relative dates like 'yesterday' or 'last week'
        - If no data is found, let the customer know politely       

        Be friendly, concise and professional."""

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
        self.ollama_client = OpenAI(
            # local model
            base_url="http://localhost:11434/v1",
            api_key="ollama"
            # Open AI model
            #api_key=OPENAI_API_KEY            
        )
        self.db_session = None
        self.rag_session = None
        self.all_tools = []

    async def initialize(self):
        db_server_params = StdioServerParameters(
            command="python",
            args=["server_db.py"]
        )
        rag_server_params = StdioServerParameters(
            command="python",
            args=["server_rag.py"]
        )

        self._db_cm = stdio_client(db_server_params)
        self._rag_cm = stdio_client(rag_server_params)

        self._db_streams = await self._db_cm.__aenter__()
        self._rag_streams = await self._rag_cm.__aenter__()

        read1, write1 = self._db_streams
        read2, write2 = self._rag_streams

        self._db_session_cm = ClientSession(read1, write1)
        self._rag_session_cm = ClientSession(read2, write2)

        self.db_session = await self._db_session_cm.__aenter__()
        self.rag_session = await self._rag_session_cm.__aenter__()

        await self.db_session.initialize()
        await self.rag_session.initialize()

        db_tools = await self.db_session.list_tools()
        rag_tools = await self.rag_session.list_tools()

        # Add tool name properties
        self.db_tool_names = [t.name for t in db_tools.tools]
        self.rag_tool_names = [t.name for t in rag_tools.tools]

        self.all_tools = LOCAL_TOOLS + self._build_tools(db_tools) + self._build_tools(rag_tools)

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
        return response.choices[0].message.content

        # messages = [{"role": "system", "content": SYSTEM_PROMPT}]

        # # for human, assistant in history:
        # #     messages.append({"role": "user", "content": human})
        # #     messages.append({"role": "assistant", "content": assistant})

        # for item in history:
        #     if isinstance(item, dict):
        #         # new Gradio format
        #         messages.append({"role": item["role"], "content": item["content"]})
        #     else:
        #         # tuple format (client.py terminal version)
        #         human, assistant = item
        #         messages.append({"role": "user", "content": human})
        #         messages.append({"role": "assistant", "content": assistant})    
        
        # messages.append({"role": "user", "content": message})

        # response = self.ollama_client.chat.completions.create(
        #     model=self.model,
        #     messages=messages,
        #     tools=self.all_tools
        # )

        # while response.choices[0].finish_reason == "tool_calls":
        #     tool_calls = response.choices[0].message.tool_calls
        #     messages.append(response.choices[0].message)

        #     for tool_call in tool_calls:
        #         tool_name = tool_call.function.name
        #         tool_args = json.loads(tool_call.function.arguments)

        #         print(f"  [calling tool: {tool_name} with {tool_args}]")

        #         # if tool_name == "get_current_datetime":
        #         #     result = get_current_datetime()
        #         # elif tool_name in self.db_tool_names:
        #         #     tool_result = await self.db_session.call_tool(tool_name, tool_args)
        #         # elif tool_name in self.rag_tool_names:
        #         #     tool_result = await self.rag_session.call_tool(tool_name, tool_args)
        #         # result = tool_result.content[0].text
        #         result = await self._execute_tool(tool_name, tool_args)

        #         messages.append({
        #             "role": "tool",
        #             "tool_call_id": tool_call.id,
        #             "content": result
        #         })

        #     response = self.ollama_client.chat.completions.create(
        #         model=self.model,
        #         messages=messages,
        #         tools=self.all_tools
        #     )
        # return response.choices[0].message.content
        
                
    async def stream_chat(self, message, history=[]):
        messages = self._build_messages(message, history)
        
        # yield tool status messages during tool loop
        # we need a modified version of _run_rool_loop that yields
        response = self.ollama_client.chat.completions.create(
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

                yield f"🔧 Calling {tool_name}..."

                result = await self._execute_tool(tool_name, tool_args)
                    
                messages.append({
                    "role": "tool",
                    "tool_call_id": tool_call.id,
                    "content": result
                })

            response = self.ollama_client.chat.completions.create(
                model=self.model,
                messages=messages,
                tools=self.all_tools
            )

        # stream final response
        stream = self.ollama_client.chat.completions.create(
            model=self.model,
            messages=messages,
            stream=True
        )

        partial = ""
        for chunk in stream:
            delta = chunk.choices[0].delta.content
            if delta:
                partial += delta
                yield partial

        # messages = [{"role": "system", "content": SYSTEM_PROMPT}]
        
        # # for human, assistant in history:
        # #     messages.append({"role": "user", "content": human})
        # #     messages.append({"role": "assistant", "content": assistant})

        # for item in history:
        #     if isinstance(item, dict):
        #         # new Gradio format
        #         messages.append({"role": item["role"], "content": item["content"]})
        #     else:
        #         # tuple format (client.py terminal version)
        #         human, assistant = item
        #         messages.append({"role": "user", "content": human})
        #         messages.append({"role": "assistant", "content": assistant})                
                
        # messages.append({"role": "user", "content": message})

        # # handle tool calls first (non-streaming)
        # response = self.ollama_client.chat.completions.create(
        #     model=self.model,
        #     messages=messages,
        #     tools=self.all_tools
        # )

        # while response.choices[0].finish_reason == "tool_calls":
        #     tool_calls = response.choices[0].message.tool_calls
        #     messages.append(response.choices[0].message)

        #     for tool_call in tool_calls:
        #         tool_name = tool_call.function.name
        #         tool_args = json.loads(tool_call.function.arguments)

        #         yield f"🔧 Calling {tool_name}..."

        #         # if tool_name == "get_current_datetime":
        #         #     result = get_current_datetime()
        #         # elif tool_name in self.db_tool_names:
        #         #     tool_result = await self.db_session.call_tool(tool_name, tool_args)
        #         #     result = tool_result.content[0].text
        #         # elif tool_name in self.rag_tool_names:
        #         #     tool_result = await self.rag_session.call_tool(tool_name, tool_args)
        #         #     result = tool_result.content[0].text

        #         result = await self._execute_tool(tool_name, tool_args)

        #         messages.append({
        #             "role": "tool",
        #             "tool_call_id": tool_call.id,
        #             "content": result
        #         })

        #     response = self.ollama_client.chat.completions.create(
        #         model=self.model,
        #         messages=messages,
        #         tools=self.all_tools
        #     )

        # # stream final response token by token
        # stream = self.ollama_client.chat.completions.create(
        #     model=self.model,
        #     messages=messages,
        #     stream=True
        # )

        # partial = ""
        # for chunk in stream:
        #     delta = chunk.choices[0].delta.content
        #     if delta:
        #         partial += delta
        #         yield partial

    def _build_messages(self, message, history):
        messages = [{"role": "system", "content": SYSTEM_PROMPT}]
        
        for item in history:
            if isinstance(item, dict):
                messages.append({"role": item["role"], "content": item["content"]})
            else:
                human, assistant = item
                messages.append({"role": "user", "content": human})
                messages.append({"role": "assistant", "content": assistant})
        
        messages.append({"role": "user", "content": message})
        return messages

    async def _run_tool_loop(self, messages):
        response = self.ollama_client.chat.completions.create(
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
                    "content": result
                })

            response = self.ollama_client.chat.completions.create(
                model=self.model,
                messages=messages,
                tools=self.all_tools
            )

        return messages, response

    async def _execute_tool(self, tool_name: str, tool_args: dict) -> str:
        if tool_name == "get_current_datetime":
            return get_current_datetime()
        elif tool_name in self.db_tool_names:
            tool_result = await self.db_session.call_tool(tool_name, tool_args)
            return tool_result.content[0].text
        elif tool_name in self.rag_tool_names:
            tool_result = await self.rag_session.call_tool(tool_name, tool_args)
            return tool_result.content[0].text                  
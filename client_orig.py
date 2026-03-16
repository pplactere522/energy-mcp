# import asyncio
# import json
# from openai import OpenAI
# from mcp import ClientSession, StdioServerParameters
# from mcp.client.stdio import stdio_client
# from datetime import datetime

# MODEL_NAME="qwen2:7b"

# SYSTEM_PROMPT=f"""You are a helpful customer service assistant for an energy company.
#         You help customers query their electrical readings and understand their energy usage.
#         You can also search internal documentation to answer questions about services and policies.

#         Today's date is {datetime.now().strftime('%Y-%m-%d')}.

        
#         When a customer asks about their readings:
#         - Always ask for their customer ID if they don't provide it
#         - Available measurements are: voltage, current, power
#         - Available customers are: cust_001, cust_002, cust_003
#         - Never guess dates, use today's date as reference for relative dates like 'yesterday' or 'last week'
#         - If no data is found, let the customer know politely
        
#         When a customer asks about how something works or needs help use search_docs.

#         Be friendly, concise and professional."""

# def get_current_datetime() -> str:
#     return datetime.now().strftime("%Y-%m-%d %H:%M:%S")

# LOCAL_TOOLS = [
#     {
#         "type": "function",
#         "function": {
#             "name": "get_current_datetime",
#             "description": """Get the current date and time.
#             Always call this first when the user references relative time.
#             like 'last Tuesday', 'yesterday', 'this month', 'last week' etc.
#             Never guess the date.""",
#             "parameters": {"type": "object", "properties": {}}
#         }
#     }
# ]
# print(LOCAL_TOOLS)
# async def main():
#     # Using open ai libs but point at local model
#     ollama_client = OpenAI(
#         # local model
#         base_url="http://localhost:11434/v1",
#         api_key="ollama"
#         # Open AI model
#         #api_key="your-openai-key-here"
#     )

#     db_server_params = StdioServerParameters(
#         command="python",
#         args=["server_db.py"]
#     )

#     rag_server_params = StdioServerParameters(
#         command="python",
#         args=["server_rag.py"]
#     )

#     async with stdio_client(db_server_params) as (read1, write1):
#         async with stdio_client(rag_server_params) as (read2, write2):
#             async with ClientSession(read1, write1) as db_server_session:
#                 async with ClientSession(read2, write2) as rag_server_session:
#                     await db_server_session.initialize()
#                     await rag_server_session.initialize()

#                     # get tools from both servers
#                     print("Connecting to MCP servers...")

#                     db_tool_result = await db_server_session.list_tools()
#                     rag_tool_result = await rag_server_session.list_tools()

#                     # gets tools from your MCP servers

#                     def build_tools(tools_result):
#                         return [
#                             {
#                                 "type": "function",
#                                 "function": {
#                                     "name": t.name,
#                                     "description": t.description,
#                                     "parameters": t.inputSchema
#                                 }
#                             }
#                             for t in tools_result.tools
#                         ]

#                     db_tools = build_tools(db_tool_result)
#                     rag_tools = build_tools(rag_tool_result)
#                     all_tools = LOCAL_TOOLS + db_tools + rag_tools

#                     print(f"Loaded {len(db_tools)} db tool(s):")
#                     for t in db_tool_result.tools:
#                         print(f"  - {t.name}")

#                     print(f"Loaded {len(rag_tools)} RAG tool(s):")
#                     for t in rag_tool_result.tools:
#                         print(f"  - {t.name}")
#                     print()

#                     # keep conversation history so Claude remembers context
#                     messages = [
#                         {
#                             "role": "system",
#                             "content": SYSTEM_PROMPT
#                         }
#                     ]

#                     print("Chat Assistant")
#                     print("Type 'quit' to exit\n")

#                     while True:
#                         question = input("You: ").strip()
                        
#                         if question.lower() == "quit":
#                             print("Goodbye!")
#                             break
                        
#                         if not question:
#                             continue

#                         messages.append({"role": "user", "content": question})

#                         response = ollama_client.chat.completions.create(
#                             model=MODEL_NAME,
#                             messages=messages,
#                             tools=all_tools
#                         )

#                         while response.choices[0].finish_reason == "tool_calls":
#                             tool_calls = response.choices[0].message.tool_calls
#                             messages.append(response.choices[0].message)

#                             for tool_call in tool_calls:
#                                 tool_name = tool_call.function.name
#                                 tool_args = json.loads(tool_call.function.arguments)

#                                 print(f"  [calling tool: {tool_name} with {tool_args}]")
                                
#                                 # route to correct server
#                                 if tool_name == "query_readings":
#                                     tool_result = await db_server_session.call_tool(tool_name, tool_args)
#                                 elif tool_name == "search_docs": 
#                                     tool_result = await rag_server_session.call_tool(tool_name, tool_args)

#                                 messages.append({
#                                     "role": "tool",
#                                     "tool_call_id": tool_call.id,
#                                     "content": tool_result.content[0].text
#                                 })

#                             response = ollama_client.chat.completions.create(
#                                 model="qwen2:7b",
#                                 messages=messages,
#                                 tools=all_tools
#                             )

#                         answer = response.choices[0].message.content
#                         messages.append({"role": "assistant", "content": answer})
#                         print(f"Assistant: {answer}\n")

# if __name__ == "__main__":
#     asyncio.run(main())

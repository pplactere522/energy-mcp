import asyncio
import gradio as gr
from mcp_client import EnergyMCPClient
import user

client = EnergyMCPClient()

async def chat_async(message, history):
    async for chunk in client.stream_chat(message, history):
        yield chunk

async def main():
    await client.initialize()

    demo = gr.ChatInterface(
        fn=chat_async,
        title="Chat Assistant",
        examples=[
            "What was my max voltage in January?",
            f"What is my average current for {user.UserSet.CURRENT_USER_UID} last month?",
            "How do I read my energy bill?",
            "show me events where voltage exceeded 130V",
            "Show me a graph of last months Q14 wh",
        ]
    )
    demo.launch(prevent_thread_lock=True)
    
    # keep running
    while True:
        await asyncio.sleep(1)

if __name__ == "__main__":
    asyncio.run(main())
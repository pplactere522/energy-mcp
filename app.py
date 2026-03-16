import asyncio
import gradio as gr
from mcp_client import EnergyMCPClient

client = EnergyMCPClient()

async def chat_async(message, history):
    async for chunk in client.stream_chat(message, history):
        yield chunk

async def main():
    await client.initialize()

    demo = gr.ChatInterface(
        fn=chat_async,
        title="Energy Assistant",
        examples=[
            "What was my max voltage in January?",
            "What is my average current for {USER_ID} last month?",
            "How do I read my energy bill?"
        ]
    )
    demo.launch(prevent_thread_lock=True)
    
    # keep running
    while True:
        await asyncio.sleep(1)

if __name__ == "__main__":
    asyncio.run(main())
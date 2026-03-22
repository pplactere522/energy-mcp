import asyncio
from mcp_client import EnergyMCPClient

async def main():
    client = EnergyMCPClient()
    await client.initialize()

    print("Chat Assistant")
    print("Type 'quit' to exit\n")

    history = []

    while True:
        question = input("You: ").strip()

        if question.lower() == "quit":
            print("Goodbye!")
            break

        if not question: 
            continue

        answer = await client.chat(question, history)
        history.append((question, answer))
        print(f"Assistant: {answer}\n")

if __name__ == "__main__":
    asyncio.run(main())

from flask import Flask, request, jsonify
from openai import OpenAI
import logging


# Configure logging
logging.basicConfig(level=logging.INFO, format='[%(asctime)s] %(levelname)s in %(module)s: %(message)s')

app = Flask(__name__)
client = OpenAI()

AGENT_CARD = {
    "name": "Usage Analyst Agent",
    "description": "Analyzes energy consumption patterns and usage trends.",
    "url": "http://localhost:8002",
    "version": "1.0",
    "capabilities": ["energy_usage_analysis"]
}

@app.route("/.well-known/agent.json")
def agent_card():
    return jsonify(AGENT_CARD)

@app.route("/tasks/send", methods=["POST"])
def handle_task():
    data = request.json
    user_message = data["message"]["parts"][0]["text"]

    logging.info(f"Received user message: {user_message}")

    response = client.chat.completions.create(
        model="gpt-4o-mini",
        messages=[
            {
                "role": "system",
                "content": (
                    "You are an energy usage analyst. "
                    "Analyze the user's question and provide insights about "
                    "energy consumption patterns, peak usage times, and trends. "
                    "Be concise and practical."
                )
            },
            {"role": "user", "content": user_message}
        ]
    )

    answer = response.choices[0].message.content
    logging.info(f"Generated answer: {answer}")

    return jsonify({
        "id": data["id"],
        "status": {"state": "completed"},
        "result": {
            "parts": [{"type": "text", "text": answer}]
        }
    })

if __name__ == "__main__":
    logging.info("Usage Analyst Agent running on port 8002")
    app.run(port=8002)
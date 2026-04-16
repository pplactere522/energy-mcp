
from flask import Flask, request, jsonify
from openai import OpenAI
import logging


# Configure logging
logging.basicConfig(level=logging.INFO, format='[%(asctime)s] %(levelname)s in %(module)s: %(message)s')

app = Flask(__name__)
client = OpenAI()

AGENT_CARD = {
    "name": "Cost Advisor Agent",
    "description": "Provides energy cost-saving recommendations and financial insights.",
    "url": "http://localhost:8003",
    "version": "1.0",
    "capabilities": ["energy_cost_advice"]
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
                    "You are an energy cost advisor. "
                    "Analyze the user's question and provide actionable cost-saving "
                    "recommendations, rate optimization strategies, and financial insights "
                    "related to energy usage. Be concise and practical."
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
    logging.info("Cost Advisor Agent running on port 8003")
    app.run(port=8003)

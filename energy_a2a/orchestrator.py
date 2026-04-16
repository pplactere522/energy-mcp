from flask import Flask, request, jsonify
from openai import OpenAI
import requests
import uuid
import logging


# Configure logging
logging.basicConfig(level=logging.INFO, format='[%(asctime)s] %(levelname)s in %(module)s: %(message)s')

app = Flask(__name__)
client = OpenAI()

AGENT_CARD = {
    "name": "Orchestrator Agent",
    "description": "Receives user energy questions, delegates to specialist agents, and assembles the final answer.",
    "url": "http://localhost:8001",
    "version": "1.0",
    "capabilities": ["orchestration"]
}

USAGE_AGENT_URL = "http://localhost:8002"
COST_AGENT_URL = "http://localhost:8003"


def call_agent(base_url: str, message: str) -> str:
    """Send a task to a specialist agent and return its text response."""
    payload = {
        "id": str(uuid.uuid4()),
        "message": {
            "parts": [{"type": "text", "text": message}]
        }
    }
    logging.info(f"Calling agent at {base_url} with message: {message}")
    try:
        resp = requests.post(f"{base_url}/tasks/send", json=payload, timeout=30)
        resp.raise_for_status()
        agent_response = resp.json()["result"]["parts"][0]["text"]
        logging.info(f"Response from agent at {base_url}: {agent_response}")
        return agent_response
    except Exception as e:
        logging.error(f"Error calling agent at {base_url}: {e}")
        return f"[Agent at {base_url} unavailable: {e}]"


@app.route("/.well-known/agent.json")
def agent_card():
    return jsonify(AGENT_CARD)


@app.route("/tasks/send", methods=["POST"])
def handle_task():
    data = request.json
    user_message = data["message"]["parts"][0]["text"]

    logging.info(f"Received user message: {user_message}")

    # Ask the LLM which specialist(s) to invoke
    routing_response = client.chat.completions.create(
        model="gpt-4o-mini",
        messages=[
            {
                "role": "system",
                "content": (
                    "You are an orchestrator for an energy management system. "
                    "Given the user's question, decide which specialist agents to call. "
                    "Reply with ONLY a JSON object with boolean fields: "
                    "{\"usage\": true/false, \"cost\": true/false}. "
                    "Set usage=true for questions about consumption patterns, trends, or usage data. "
                    "Set cost=true for questions about saving money, rates, or cost optimization. "
                    "Both can be true if the question covers multiple areas."
                )
            },
            {"role": "user", "content": user_message}
        ]
    )

    import json
    try:
        routing = json.loads(routing_response.choices[0].message.content)
        logging.info(f"Routing decision: {routing}")
    except Exception as e:
        logging.error(f"Error parsing routing response: {e}")
        routing = {"usage": True, "cost": True}

    specialist_results = []

    if routing.get("usage"):
        logging.info("Invoking Usage Analyst Agent...")
        usage_answer = call_agent(USAGE_AGENT_URL, user_message)
        specialist_results.append(f"**Usage Analysis:**\n{usage_answer}")

    if routing.get("cost"):
        logging.info("Invoking Cost Advisor Agent...")
        cost_answer = call_agent(COST_AGENT_URL, user_message)
        specialist_results.append(f"**Cost Advice:**\n{cost_answer}")

    if not specialist_results:
        # Fallback: answer directly
        logging.info("No specialist agents selected, using fallback answer.")
        fallback = client.chat.completions.create(
            model="gpt-4o-mini",
            messages=[
                {"role": "system", "content": "You are a helpful energy management assistant."},
                {"role": "user", "content": user_message}
            ]
        )
        final_answer = fallback.choices[0].message.content
    else:
        combined = "\n\n".join(specialist_results)

        # Synthesize a unified answer
        logging.info("Synthesizing final answer from specialist responses.")
        synthesis = client.chat.completions.create(
            model="gpt-4o-mini",
            messages=[
                {
                    "role": "system",
                    "content": (
                        "You are an orchestrator that synthesizes insights from specialist agents "
                        "into a single, coherent, well-structured response for the user. "
                        "Do not repeat the headers verbatim — integrate the information naturally."
                    )
                },
                {
                    "role": "user",
                    "content": (
                        f"User question: {user_message}\n\n"
                        f"Specialist responses:\n{combined}"
                    )
                }
            ]
        )
        final_answer = synthesis.choices[0].message.content

    logging.info(f"Final answer: {final_answer}")

    return jsonify({
        "id": data["id"],
        "status": {"state": "completed"},
        "result": {
            "parts": [{"type": "text", "text": final_answer}]
        }
    })


if __name__ == "__main__":
    logging.info("Orchestrator Agent running on port 8001")
    app.run(port=8001)

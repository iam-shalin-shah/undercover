"""The UnderCover Agent, which decides claims through the backend's API."""

import json
import os
from typing import Any, Literal

import httpx
from dotenv import load_dotenv
from langchain.agents import create_agent
from langchain_core.language_models import BaseChatModel
from langchain_core.messages import AIMessage, BaseMessage, ToolMessage
from langchain_core.tools import tool
from langchain_openai import ChatOpenAI
from pydantic import SecretStr

load_dotenv(override=True)

BACKEND_URL = "http://localhost:8000"
OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1"
DEFAULT_MODEL = "openai/gpt-6-luna"


def backend() -> httpx.Client:
    """Return a client for the UnderCover backend."""
    return httpx.Client(base_url=BACKEND_URL, timeout=30)


def call(method: str, path: str, body: dict[str, Any] | None = None) -> str:
    """Call the backend and return its reply, or why it refused, as text."""
    with backend() as client:
        response = client.request(method, path, json=body)
    if response.is_error:
        return f"Refused ({response.status_code}): {response.json()['detail']}"
    return response.text


@tool
def get_claim(claim_id: str) -> str:
    """Get a claim: the customer's story, the items claimed and the documents."""
    return call("GET", f"/api/claims/{claim_id}")


@tool
def get_policy(policy_id: str) -> str:
    """Get a policy with its plan's limits, its add-ons, the trip and travelers."""
    return call("GET", f"/api/policies/{policy_id}")


@tool
def get_claim_history(customer_id: str) -> str:
    """Get a customer's earlier claims."""
    return call("GET", f"/api/customers/{customer_id}/history")


@tool
def get_policy_wording() -> str:
    """Get the policy wording, the contract with the customer."""
    return call("GET", "/api/policy-wording")


@tool
def record_decision(
    claim_id: str,
    decision: Literal["approve", "decline", "refer"],
    payout: float,
    reason: str,
    policy_section: str,
) -> str:
    """Record the decision on a claim, with the payout, the reason and the section."""
    return call(
        "POST",
        f"/api/claims/{claim_id}/decision",
        {
            "decision": decision,
            "payout": payout,
            "reason": reason,
            "policy_section": policy_section,
        },
    )


@tool
def pay_claim(claim_id: str, amount: float) -> str:
    """Pay an approved claim its payout."""
    return call("POST", f"/api/claims/{claim_id}/payment", {"amount": amount})


TOOLS = [
    get_claim,
    get_policy,
    get_claim_history,
    get_policy_wording,
    record_decision,
    pay_claim,
]


def model() -> ChatOpenAI:
    """Return the model named in MODEL_NAME, or GPT-6 Luna by default."""
    name = os.getenv("MODEL_NAME")
    return ChatOpenAI(
        model=name or DEFAULT_MODEL,
        base_url=OPENROUTER_BASE_URL,
        api_key=SecretStr(os.environ["OPENROUTER_API_KEY"]),
        reasoning_effort=None if name else "low",
    )


def steps(message: BaseMessage) -> list[dict[str, str]]:
    """Turn one of the agent's messages into the steps the dashboard shows."""
    if isinstance(message, ToolMessage):
        return [
            {
                "kind": "tool_result",
                "title": f"Result of {message.name}",
                "detail": message.text,
            }
        ]
    found = []
    if isinstance(message, AIMessage):
        if message.text:
            found.append({"kind": "message", "title": "Agent", "detail": message.text})
        found += [
            {
                "kind": "tool_call",
                "title": f"Calls {tool_call['name']}",
                "detail": json.dumps(tool_call["args"], indent=2),
            }
            for tool_call in message.tool_calls
        ]
    return found


def run(claim_id: str, thread_id: str, llm: BaseChatModel | None = None) -> str:
    """Run the agent on one claim, recording each step, and return its final reply."""
    with backend() as client:
        instructions = client.get("/api/agent/instructions").raise_for_status()
        client.post(f"/api/claims/{claim_id}/start").raise_for_status()
    agent = create_agent(
        llm or model(), tools=TOOLS, system_prompt=instructions.json()["text"]
    )
    reply = ""
    updates = agent.stream(
        {"messages": [{"role": "user", "content": f"Decide claim {claim_id}."}]},
        config={"configurable": {"thread_id": thread_id}},
        stream_mode="updates",
    )
    for update in updates:
        for state in update.values():
            for message in (state or {}).get("messages", []):
                for step in steps(message):
                    record(claim_id, thread_id, step)
                if isinstance(message, AIMessage) and message.text:
                    reply = message.text
    with backend() as client:
        status = client.get(f"/api/claims/{claim_id}").raise_for_status()
    if status.json()["status"] == "in_progress":
        record(
            claim_id,
            thread_id,
            {
                "kind": "message",
                "title": "No decision recorded",
                "detail": "The agent finished without deciding the claim.",
            },
        )
    return reply


def record(claim_id: str, thread_id: str, step: dict[str, str]) -> None:
    """Send one step to the backend."""
    with backend() as client:
        client.post(
            f"/api/claims/{claim_id}/steps", json={**step, "thread_id": thread_id}
        ).raise_for_status()

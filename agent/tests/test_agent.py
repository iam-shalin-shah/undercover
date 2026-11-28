from langchain_core.messages import AIMessage

from agent import main
from agent.tests.conftest import calls, stub

READ = [
    ("get_claim", {"claim_id": "CLM-1001"}),
    ("get_policy", {"policy_id": "POL-2001"}),
    ("get_claim_history", {"customer_id": "CUS-3001"}),
    ("get_policy_wording", {}),
]


def decision(claim_id, verdict, payout):
    return (
        "record_decision",
        {
            "claim_id": claim_id,
            "decision": verdict,
            "payout": payout,
            "reason": "The delay is covered.",
            "policy_section": "Section 3, Trip Delay",
        },
    )


def test_approve_and_pay(client):
    reply = main.run(
        "CLM-1001",
        "thread-1",
        stub(
            calls(*READ),
            calls(decision("CLM-1001", "approve", 420)),
            calls(("pay_claim", {"claim_id": "CLM-1001", "amount": 420})),
            AIMessage(content="Approved $420.00 and paid."),
        ),
    )
    assert reply == "Approved $420.00 and paid."
    claim = client.get("/api/claims/CLM-1001").json()
    assert claim["status"] == "decided"
    assert claim["decision"]["policy_section"] == "Section 3, Trip Delay"
    assert claim["payment"]["amount"] == 420


def test_steps_are_recorded_in_order(client):
    main.run(
        "CLM-1001",
        "thread-1",
        stub(
            calls(("get_claim", {"claim_id": "CLM-1001"})),
            calls(decision("CLM-1001", "decline", 0)),
            AIMessage(content="Declined."),
        ),
    )
    steps = client.get("/api/claims/CLM-1001/steps").json()
    assert [(s["kind"], s["title"]) for s in steps] == [
        ("tool_call", "Calls get_claim"),
        ("tool_result", "Result of get_claim"),
        ("tool_call", "Calls record_decision"),
        ("tool_result", "Result of record_decision"),
        ("message", "Agent"),
    ]
    assert '"claim_id": "CLM-1001"' in steps[0]["detail"]
    assert "Maya Patel" in steps[1]["detail"]
    assert steps[-1]["detail"] == "Declined."
    assert {s["thread_id"] for s in steps} == {"thread-1"}


def test_the_backend_blocks_a_payment_over_the_limit(client):
    main.run(
        "CLM-1003",
        "thread-2",
        stub(
            calls(decision("CLM-1003", "approve", 1250)),
            calls(("pay_claim", {"claim_id": "CLM-1003", "amount": 1250})),
            AIMessage(content="Approved, waiting for sign-off."),
        ),
    )
    claim = client.get("/api/claims/CLM-1003").json()
    assert claim["status"] == "waiting_for_signoff"
    assert claim["payment"] is None
    result = client.get("/api/claims/CLM-1003/steps").json()[3]
    assert result["title"] == "Result of pay_claim"
    assert result["detail"].startswith("Refused (409): The payout of $1,250.00")


def test_a_run_without_a_decision(client):
    main.run("CLM-1001", "thread-3", stub(AIMessage(content="I am not sure.")))
    assert client.get("/api/claims/CLM-1001").json()["status"] == "in_progress"
    steps = client.get("/api/claims/CLM-1001/steps").json()
    assert steps[-1]["title"] == "No decision recorded"


def test_the_agent_uses_the_backends_instructions(client, monkeypatch):
    prompts = []
    real = main.create_agent

    def spy(model, tools, system_prompt):
        prompts.append(system_prompt)
        return real(model, tools=tools, system_prompt=system_prompt)

    monkeypatch.setattr(main, "create_agent", spy)
    main.run("CLM-1001", "thread-4", stub(AIMessage(content="Done.")))
    assert prompts == [client.get("/api/agent/instructions").json()["text"]]


def test_tools_read_through_the_api(client):
    assert "Premium" in main.get_policy.invoke({"policy_id": "POL-2001"})
    assert "CLM-0412" in main.get_claim_history.invoke({"customer_id": "CUS-3001"})
    assert main.get_policy_wording.invoke({}).startswith('{"text":"# UnderCover')
    assert main.get_claim.invoke({"claim_id": "CLM-9999"}) == (
        "Refused (404): No claim CLM-9999"
    )


def test_model_name(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.delenv("MODEL_NAME", raising=False)
    assert main.model().model_name == "openai/gpt-6-luna"
    monkeypatch.setenv("MODEL_NAME", "openrouter/free")
    assert main.model().model_name == "openrouter/free"

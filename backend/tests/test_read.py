from pathlib import Path

from backend import seed
from backend.main import INSTRUCTIONS, app


def test_queue(client):
    claims = client.get("/api/claims").json()
    assert len(claims) == 25
    assert {claim["status"] for claim in claims} == {"waiting"}
    dates = [claim["submitted_on"] for claim in claims]
    assert dates == sorted(dates)
    assert claims[0]["customer_name"]
    assert {(claim["decision"], claim["payout"]) for claim in claims} == {(None, None)}


def test_queue_shows_each_decision(client):
    client.post("/api/claims/CLM-1001/start")
    client.post(
        "/api/claims/CLM-1001/decision",
        json={
            "decision": "approve",
            "payout": 420,
            "reason": "Covered.",
            "policy_section": "Section 3",
        },
    )
    claims = {claim["claim_id"]: claim for claim in client.get("/api/claims").json()}
    assert claims["CLM-1001"]["decision"] == "approve"
    assert claims["CLM-1001"]["payout"] == 420
    assert claims["CLM-1001"]["status"] == "decided"
    assert claims["CLM-1002"]["decision"] is None
    assert claims["CLM-1001"]["paid"] is None
    client.post("/api/claims/CLM-1001/payment", json={"amount": 420})
    paid = client.get("/api/claims").json()[0]
    assert paid["paid"] == 420
    assert paid["plan"] == "premium"
    assert paid["incident_location"] == "Rome, Italy"


def test_claim(client):
    claim = client.get("/api/claims/CLM-1001").json()
    assert claim["customer_name"] == "Maya Patel"
    assert len(claim["items"]) == 3
    assert claim["documents"]
    assert claim["status"] == "waiting"
    assert claim["decision"] is None
    assert claim["payment"] is None
    assert claim["sign_off"] is None


def test_unknown_claim(client):
    response = client.get("/api/claims/CLM-9999")
    assert response.status_code == 404
    assert response.json() == {"detail": "No claim CLM-9999"}


def test_policy(client):
    policy = client.get("/api/policies/POL-2001").json()
    assert policy["plan"]["plan"] == "premium"
    assert policy["plan"]["trip_delay_max"] == 800
    assert policy["plan"]["deductible"] == 50
    assert policy["plan"]["deductible_applies_to"] == ["baggage", "emergency_medical"]
    assert policy["add_ons"] == []
    assert policy["travelers"] == ["Maya Patel"]


def test_policy_with_add_ons(client):
    policies = seed.load("policies.json")
    with_add_on = next(p for p in policies if p["add_ons"])
    policy = client.get(f"/api/policies/{with_add_on['policy_id']}").json()
    assert [a["add_on"] for a in policy["add_ons"]] == sorted(with_add_on["add_ons"])


def test_unknown_policy(client):
    assert client.get("/api/policies/POL-9999").status_code == 404


def test_claim_history_leaves_out_personal_details(client):
    history = client.get("/api/customers/CUS-3001/history").json()
    assert history["name"] == "Maya Patel"
    assert [c["claim_id"] for c in history["previous_claims"]] == ["CLM-0412"]
    assert set(history) == {"customer_id", "name", "previous_claims"}


def test_unknown_customer(client):
    assert client.get("/api/customers/CUS-9999/history").status_code == 404


def test_policy_wording(client):
    text = client.get("/api/policy-wording").json()["text"]
    assert text.startswith("# UnderCover Travel Insurance: Policy Wording")


def test_instructions(client):
    text = client.get("/api/agent/instructions").json()["text"]
    assert text == INSTRUCTIONS.read_text(encoding="utf-8")


def test_handlers(client):
    handlers = client.get("/api/handlers").json()
    assert [h["handler_id"] for h in handlers] == ["HND-01", "HND-02", "HND-03"]


def test_every_operation_is_documented_with_required_inputs(client):
    schema = client.get("/openapi.json").json()
    for path, operations in schema["paths"].items():
        for operation in operations.values():
            assert operation["operationId"], path
            assert operation["summary"], path
            assert operation.get("description"), path
            for parameter in operation.get("parameters", []):
                assert parameter["required"], path
            body = operation.get("requestBody")
            if body:
                assert body["required"], path
                ref = body["content"]["application/json"]["schema"]["$ref"]
                model = schema["components"]["schemas"][ref.split("/")[-1]]
                assert set(model.get("required", [])) == set(model["properties"])
    assert app.openapi()


def test_seed_never_reads_the_evals(monkeypatch, tmp_path, capsys):
    monkeypatch.setenv("UNDERCOVER_DB", str(tmp_path / "seed.db"))
    read = []
    original = seed.load
    monkeypatch.setattr(seed, "load", lambda name: read.append(name) or original(name))
    seed.main()
    assert read
    for name in read:
        assert (seed.DATA / name).parent == seed.DATA
    assert not any("evals" in name for name in read)
    assert capsys.readouterr().out == (
        "Loaded 25 claims, 50 policies, 49 customers, 3 plans, 3 handlers\n"
    )
    assert Path(tmp_path / "seed.db").exists()

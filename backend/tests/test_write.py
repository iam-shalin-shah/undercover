import sqlite3

import pytest

from backend import db, main

APPROVE = {"decision": "approve", "reason": "Covered.", "policy_section": "Section 3"}


def decide(client, claim_id, decision, payout):
    client.post(f"/api/claims/{claim_id}/start")
    return client.post(
        f"/api/claims/{claim_id}/decision",
        json={**APPROVE, "decision": decision, "payout": payout},
    )


def pay(client, claim_id, amount):
    return client.post(f"/api/claims/{claim_id}/payment", json={"amount": amount})


def test_start(client):
    assert client.post("/api/claims/CLM-1001/start").json()["status"] == "in_progress"
    assert client.post("/api/claims/CLM-1001/start").json()["status"] == "in_progress"


def test_start_a_decided_claim(client):
    decide(client, "CLM-1001", "decline", 0)
    response = client.post("/api/claims/CLM-1001/start")
    assert response.status_code == 409
    assert response.json()["detail"] == "CLM-1001 is decided, so it can't be started"


def test_steps(client):
    for title in ["Calls get_claim", "get_claim result"]:
        step = {"thread_id": "t1", "kind": "tool_call", "title": title, "detail": "{}"}
        assert client.post("/api/claims/CLM-1001/steps", json=step).status_code == 200
    steps = client.get("/api/claims/CLM-1001/steps").json()
    assert [s["title"] for s in steps] == ["Calls get_claim", "get_claim result"]
    assert steps[0]["id"] < steps[1]["id"]
    assert steps[0]["created_at"]
    assert client.get("/api/claims/CLM-1002/steps").json() == []


def test_steps_for_an_unknown_claim(client):
    assert client.get("/api/claims/CLM-9999/steps").status_code == 404


def test_decline(client):
    claim = decide(client, "CLM-1001", "decline", 0).json()
    assert claim["status"] == "decided"
    assert claim["decision"]["decision"] == "decline"
    assert claim["decision"]["payout"] == 0
    assert claim["decision"]["policy_section"] == "Section 3"


def test_refer(client):
    assert decide(client, "CLM-1001", "refer", 0).json()["status"] == "decided"


def test_decision_needs_a_claim_in_progress(client):
    response = client.post(
        "/api/claims/CLM-1001/decision", json={**APPROVE, "payout": 10}
    )
    assert response.status_code == 409


def test_approve_and_pay(client):
    assert decide(client, "CLM-1001", "approve", 420).json()["status"] == "decided"
    claim = pay(client, "CLM-1001", 420).json()
    assert claim["payment"]["amount"] == 420
    second = pay(client, "CLM-1001", 420)
    assert second.status_code == 409
    assert second.json()["detail"] == "CLM-1001 is already paid"


def test_pay_the_wrong_amount(client):
    decide(client, "CLM-1001", "approve", 420)
    response = pay(client, "CLM-1001", 400)
    assert response.status_code == 409
    assert response.json()["detail"] == (
        "The payment must be the approved payout of $420.00"
    )


@pytest.mark.parametrize("decision", ["decline", "refer"])
def test_pay_a_claim_that_isnt_approved(client, decision):
    decide(client, "CLM-1001", decision, 0)
    assert pay(client, "CLM-1001", 420).status_code == 409


def test_pay_an_undecided_claim(client):
    response = pay(client, "CLM-1001", 420)
    assert response.status_code == 409
    assert response.json()["detail"] == "CLM-1001 isn't approved, so it can't be paid"


def test_payment_over_the_limit_waits_for_sign_off(client):
    claim = decide(client, "CLM-1003", "approve", 1250).json()
    assert claim["status"] == "waiting_for_signoff"
    response = pay(client, "CLM-1003", 1250)
    assert response.status_code == 409
    assert response.json()["detail"] == (
        "The payout of $1,250.00 is over the $1,000.00 approval limit, "
        "so the payment waits for a handler's sign-off"
    )
    assert client.get("/api/claims/CLM-1003").json()["payment"] is None


def test_payout_at_the_limit_needs_no_sign_off(client):
    assert decide(client, "CLM-1003", "approve", 1000).json()["status"] == "decided"


def test_sign_off_releases_the_payment(client):
    decide(client, "CLM-1003", "approve", 1250)
    response = client.post(
        "/api/claims/CLM-1003/sign-off", json={"handler_id": "HND-01"}
    )
    claim = response.json()
    assert claim["status"] == "decided"
    assert claim["sign_off"]["handler_name"] == "Dana Whitfield"
    assert claim["payment"]["amount"] == 1250
    assert pay(client, "CLM-1003", 1250).status_code == 409


def test_sign_off_needs_authority(client):
    connection = sqlite3.connect(db.path())
    with connection:
        connection.execute(
            "INSERT INTO handlers VALUES ('HND-09', 'Sam Trainee', 'Trainee', 0)"
        )
    connection.close()
    decide(client, "CLM-1003", "approve", 1250)
    response = client.post(
        "/api/claims/CLM-1003/sign-off", json={"handler_id": "HND-09"}
    )
    assert response.status_code == 403
    assert response.json()["detail"] == (
        "Sam Trainee can't sign off payouts over the approval limit"
    )
    assert client.get("/api/claims/CLM-1003").json()["status"] == "waiting_for_signoff"


def test_sign_off_by_an_unknown_handler(client):
    decide(client, "CLM-1003", "approve", 1250)
    response = client.post(
        "/api/claims/CLM-1003/sign-off", json={"handler_id": "HND-99"}
    )
    assert response.status_code == 404


def test_sign_off_a_claim_that_isnt_waiting(client):
    decide(client, "CLM-1001", "approve", 420)
    response = client.post(
        "/api/claims/CLM-1001/sign-off", json={"handler_id": "HND-01"}
    )
    assert response.status_code == 409


def test_approval_above_the_amount_claimed(client):
    response = decide(client, "CLM-1001", "approve", 500)
    assert response.status_code == 422
    assert response.json()["detail"] == (
        "An approval needs a payout above $0.00 and no more than the $420.00 claimed"
    )


def test_approval_of_nothing(client):
    assert decide(client, "CLM-1001", "approve", 0).status_code == 422


def test_decline_with_a_payout(client):
    response = decide(client, "CLM-1001", "decline", 100)
    assert response.status_code == 422
    assert response.json()["detail"] == "A decline has a payout of $0.00"


def status_seen_by_another_connection(claim_id):
    connection = sqlite3.connect(db.path())
    row = connection.execute(
        "SELECT status FROM claims WHERE claim_id = ?", (claim_id,)
    ).fetchone()
    connection.close()
    return row[0]


def test_run_agent(client, monkeypatch):
    calls = []

    def fake_agent(claim_id, thread_id):
        assert status_seen_by_another_connection(claim_id) == "in_progress"
        calls.append((claim_id, thread_id))

    monkeypatch.setattr(main, "run_claim_agent", fake_agent)
    response = client.post("/api/claims/CLM-1001/run").json()
    assert response["claim_id"] == "CLM-1001"
    assert calls == [("CLM-1001", response["thread_id"])]
    assert client.get("/api/claims/CLM-1001").json()["status"] == "in_progress"


def test_run_agent_on_a_decided_claim(client, monkeypatch):
    monkeypatch.setattr(main, "run_claim_agent", lambda *args: None)
    decide(client, "CLM-1001", "decline", 0)
    assert client.post("/api/claims/CLM-1001/run").status_code == 409

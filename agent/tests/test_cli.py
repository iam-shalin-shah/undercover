from agent import __main__ as cli
from agent import main


def fake_run(client):
    def run(claim_id, thread_id):
        client.post(f"/api/claims/{claim_id}/start")
        client.post(
            f"/api/claims/{claim_id}/decision",
            json={
                "decision": "refer",
                "payout": 0,
                "reason": "Needs a handler.",
                "policy_section": "Section 11",
            },
        )
        return "Referred."

    return run


def test_one_claim(client, monkeypatch, capsys):
    monkeypatch.setattr(cli, "run", fake_run(client))
    monkeypatch.setattr(cli, "backend", main.backend)
    cli.main("CLM-1001")
    assert capsys.readouterr().out == "CLM-1001: refer $0.00, decided\n"


def test_the_whole_queue(client, monkeypatch, capsys):
    monkeypatch.setattr(cli, "run", fake_run(client))
    monkeypatch.setattr(cli, "backend", main.backend)
    client.post("/api/claims/CLM-1001/start")
    cli.main("all")
    lines = capsys.readouterr().out.splitlines()
    assert len(lines) == 24
    assert all(line.endswith("refer $0.00, decided") for line in lines)


def test_a_claim_left_undecided(client, monkeypatch, capsys):
    monkeypatch.setattr(cli, "run", lambda claim_id, thread_id: "")
    monkeypatch.setattr(cli, "backend", main.backend)
    cli.main("CLM-1001")
    assert capsys.readouterr().out == "CLM-1001: no decision, waiting\n"

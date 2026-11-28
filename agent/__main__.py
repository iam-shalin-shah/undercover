"""Run the UnderCover Agent on a claim, or on every waiting claim with `all`."""

import sys
from uuid import uuid4

from agent.main import backend, run


def main(target: str) -> None:
    """Run the agent on the claim named, or on the whole queue, and print outcomes."""
    with backend() as client:
        claims = client.get("/api/claims").raise_for_status().json()
    if target == "all":
        claim_ids = [c["claim_id"] for c in claims if c["status"] == "waiting"]
    else:
        claim_ids = [target]
    for claim_id in claim_ids:
        run(claim_id, uuid4().hex)
        with backend() as client:
            claim = client.get(f"/api/claims/{claim_id}").raise_for_status().json()
        decision = claim["decision"]
        outcome = (
            f"{decision['decision']} ${decision['payout']:,.2f}"
            if decision
            else "no decision"
        )
        print(f"{claim_id}: {outcome}, {claim['status'].replace('_', ' ')}")


if __name__ == "__main__":
    main(sys.argv[1])

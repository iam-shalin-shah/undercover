"""The UnderCover backend."""

import json
import sqlite3
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated

from fastapi import Depends, FastAPI

from backend import store
from backend.db import get_db
from backend.models import (
    AddOn,
    Claim,
    ClaimHistory,
    ClaimSummary,
    Handler,
    Plan,
    Policy,
    Text,
)
from backend.seed import DATA, seed_if_empty

INSTRUCTIONS = Path(__file__).parent / "instructions.md"


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    """Seed an empty database when the backend starts."""
    seed_if_empty()
    yield


app = FastAPI(title="UnderCover", lifespan=lifespan)
Db = Annotated[sqlite3.Connection, Depends(get_db)]


@app.get("/api/health", operation_id="health")
def health() -> dict[str, str]:
    """Check that the backend is running."""
    return {"status": "ok"}


@app.get("/api/claims", operation_id="list_claims")
def list_claims(db: Db) -> list[ClaimSummary]:
    """List the claims queue with where each claim stands."""
    return store.list_claims(db)


@app.get("/api/claims/{claim_id}", operation_id="get_claim")
def get_claim(claim_id: str, db: Db) -> Claim:
    """Get one claim in full, with its decision, sign-off and payment."""
    return store.get_claim(db, claim_id)


@app.get("/api/policies/{policy_id}", operation_id="get_policy")
def get_policy(policy_id: str, db: Db) -> Policy:
    """Get a policy with its plan's limits and its add-ons."""
    row = db.execute(
        "SELECT data FROM policies WHERE policy_id = ?", (policy_id,)
    ).fetchone()
    if row is None:
        raise store.not_found("policy", policy_id)
    policy = json.loads(row["data"])
    plan = db.execute(
        "SELECT data FROM plans WHERE plan = ?", (policy["plan"],)
    ).fetchone()
    deductible_applies_to = json.loads(store.setting(db, "deductible_applies_to"))
    add_ons = [
        AddOn(**json.loads(r["data"]))
        for r in db.execute(
            "SELECT data FROM add_ons WHERE add_on IN (SELECT value FROM json_each(?))",
            (json.dumps(policy["add_ons"]),),
        )
    ]
    policy["add_ons"] = add_ons
    policy["plan"] = Plan(
        **json.loads(plan["data"]), deductible_applies_to=deductible_applies_to
    )
    return Policy(**policy)


@app.get("/api/customers/{customer_id}/history", operation_id="get_claim_history")
def get_claim_history(customer_id: str, db: Db) -> ClaimHistory:
    """Get a customer's name and earlier claims."""
    row = db.execute(
        "SELECT data FROM customers WHERE customer_id = ?", (customer_id,)
    ).fetchone()
    if row is None:
        raise store.not_found("customer", customer_id)
    return ClaimHistory(**json.loads(row["data"]))


@app.get("/api/policy-wording", operation_id="get_policy_wording")
def get_policy_wording() -> Text:
    """Get the policy wording, the contract with the customer, as Markdown."""
    return Text(text=(DATA / "policy_wording.md").read_text(encoding="utf-8"))


@app.get("/api/agent/instructions", operation_id="get_agent_instructions")
def get_agent_instructions() -> Text:
    """Get the UnderCover Agent's instructions."""
    return Text(text=INSTRUCTIONS.read_text(encoding="utf-8"))


@app.get("/api/handlers", operation_id="list_handlers")
def list_handlers(db: Db) -> list[Handler]:
    """List the claims handlers."""
    rows = db.execute("SELECT * FROM handlers ORDER BY handler_id").fetchall()
    return [Handler(**dict(row)) for row in rows]

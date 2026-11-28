"""The UnderCover backend."""

import json
import sqlite3
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated
from uuid import uuid4

from fastapi import BackgroundTasks, Depends, FastAPI, HTTPException

from agent.main import run as run_claim_agent
from backend import store
from backend.db import get_db, now
from backend.models import (
    AddOn,
    Claim,
    ClaimHistory,
    ClaimSummary,
    DecisionIn,
    Handler,
    PaymentIn,
    Plan,
    Policy,
    RunStarted,
    SignOffIn,
    Status,
    Step,
    StepIn,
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


def money(amount: float) -> str:
    """Format an amount in US dollars."""
    return f"${amount:,.2f}"


def require_status(claim: Claim, allowed: set[Status], action: str) -> None:
    """Refuse an action the claim's state doesn't allow."""
    if claim.status not in allowed:
        state = claim.status.replace("_", " ")
        raise HTTPException(
            status_code=409, detail=f"{claim.claim_id} is {state}, so it can't {action}"
        )


def set_status(db: sqlite3.Connection, claim_id: str, status: Status) -> None:
    """Move a claim to a new state."""
    db.execute("UPDATE claims SET status = ? WHERE claim_id = ?", (status, claim_id))


@app.post("/api/claims/{claim_id}/start", operation_id="start_claim")
def start_claim(claim_id: str, db: Db) -> Claim:
    """Mark a claim as in progress."""
    claim = store.get_claim(db, claim_id)
    require_status(claim, {"waiting", "in_progress"}, "be started")
    set_status(db, claim_id, "in_progress")
    return store.get_claim(db, claim_id)


@app.post("/api/claims/{claim_id}/steps", operation_id="record_step")
def record_step(claim_id: str, step: StepIn, db: Db) -> Step:
    """Record one step the agent took on a claim."""
    store.get_claim(db, claim_id)
    created_at = now()
    cursor = db.execute(
        "INSERT INTO steps (claim_id, thread_id, kind, title, detail, created_at)"
        " VALUES (?, ?, ?, ?, ?, ?)",
        (claim_id, step.thread_id, step.kind, step.title, step.detail, created_at),
    )
    return Step(
        **step.model_dump(),
        id=cursor.lastrowid or 0,
        claim_id=claim_id,
        created_at=created_at,
    )


@app.get("/api/claims/{claim_id}/steps", operation_id="list_steps")
def list_steps(claim_id: str, db: Db) -> list[Step]:
    """List the steps the agent took on a claim, in order."""
    store.get_claim(db, claim_id)
    rows = db.execute(
        "SELECT * FROM steps WHERE claim_id = ? ORDER BY id", (claim_id,)
    ).fetchall()
    return [Step(**dict(row)) for row in rows]


@app.post("/api/claims/{claim_id}/decision", operation_id="record_decision")
def record_decision(claim_id: str, decision: DecisionIn, db: Db) -> Claim:
    """Approve, decline or refer a claim, with the payout and the reason."""
    claim = store.get_claim(db, claim_id)
    require_status(claim, {"in_progress"}, "take a decision")
    if decision.decision == "approve" and not (
        0 < decision.payout <= claim.amount_claimed
    ):
        raise HTTPException(
            status_code=422,
            detail="An approval needs a payout above $0.00 and no more than the "
            f"{money(claim.amount_claimed)} claimed",
        )
    if decision.decision != "approve" and decision.payout != 0:
        raise HTTPException(
            status_code=422, detail=f"A {decision.decision} has a payout of $0.00"
        )
    db.execute(
        "INSERT INTO decisions VALUES (?, ?, ?, ?, ?, ?)",
        (
            claim_id,
            decision.decision,
            decision.payout,
            decision.reason,
            decision.policy_section,
            now(),
        ),
    )
    limit = float(store.setting(db, "payout_approval_limit"))
    over_limit = decision.decision == "approve" and decision.payout > limit
    set_status(db, claim_id, "waiting_for_signoff" if over_limit else "decided")
    return store.get_claim(db, claim_id)


@app.post("/api/claims/{claim_id}/payment", operation_id="pay_claim")
def pay_claim(claim_id: str, payment: PaymentIn, db: Db) -> Claim:
    """Pay an approved claim the given amount."""
    claim = store.get_claim(db, claim_id)
    if claim.decision is None or claim.decision.decision != "approve":
        raise HTTPException(
            status_code=409, detail=f"{claim_id} isn't approved, so it can't be paid"
        )
    if claim.status == "waiting_for_signoff":
        limit = float(store.setting(db, "payout_approval_limit"))
        raise HTTPException(
            status_code=409,
            detail=f"The payout of {money(claim.decision.payout)} is over the "
            f"{money(limit)} approval limit, so the payment waits for a handler's "
            "sign-off",
        )
    if claim.payment is not None:
        raise HTTPException(status_code=409, detail=f"{claim_id} is already paid")
    if round(payment.amount, 2) != round(claim.decision.payout, 2):
        raise HTTPException(
            status_code=409,
            detail=f"The payment must be the approved payout of "
            f"{money(claim.decision.payout)}",
        )
    db.execute(
        "INSERT INTO payments VALUES (?, ?, ?)", (claim_id, payment.amount, now())
    )
    return store.get_claim(db, claim_id)


@app.post("/api/claims/{claim_id}/sign-off", operation_id="sign_off")
def sign_off(claim_id: str, request: SignOffIn, db: Db) -> Claim:
    """Sign off an approval over the limit as a handler, which releases the payment."""
    claim = store.get_claim(db, claim_id)
    handler = db.execute(
        "SELECT * FROM handlers WHERE handler_id = ?", (request.handler_id,)
    ).fetchone()
    if handler is None:
        raise store.not_found("handler", request.handler_id)
    require_status(claim, {"waiting_for_signoff"}, "be signed off")
    if not handler["can_approve_over_limit"]:
        raise HTTPException(
            status_code=403,
            detail=f"{handler['name']} can't sign off payouts over the approval limit",
        )
    signed_at = now()
    db.execute(
        "INSERT INTO sign_offs VALUES (?, ?, ?)",
        (claim_id, request.handler_id, signed_at),
    )
    payout = claim.decision.payout if claim.decision else 0
    db.execute("INSERT INTO payments VALUES (?, ?, ?)", (claim_id, payout, signed_at))
    set_status(db, claim_id, "decided")
    return store.get_claim(db, claim_id)


@app.post("/api/claims/{claim_id}/run", operation_id="run_agent")
def run_agent(claim_id: str, db: Db, background_tasks: BackgroundTasks) -> RunStarted:
    """Start the UnderCover Agent on a claim in the background."""
    claim = store.get_claim(db, claim_id)
    require_status(claim, {"waiting", "in_progress"}, "be run")
    set_status(db, claim_id, "in_progress")
    db.commit()  # background tasks run before the request's connection commits
    thread_id = uuid4().hex
    background_tasks.add_task(run_claim_agent, claim_id, thread_id)
    return RunStarted(claim_id=claim_id, thread_id=thread_id)

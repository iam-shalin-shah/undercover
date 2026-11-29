"""Reading UnderCover's records from the database."""

import json
import sqlite3

from fastapi import HTTPException

from backend.models import Claim, QueueEntry


def not_found(kind: str, key: str) -> HTTPException:
    """Return a 404 for a record that doesn't exist."""
    return HTTPException(status_code=404, detail=f"No {kind} {key}")


def fields(row: sqlite3.Row) -> dict[str, object]:
    """Merge a claim's seed record with its customer's name and current status."""
    return {
        **json.loads(row["data"]),
        "customer_name": row["customer_name"],
        "status": row["status"],
    }


def list_claims(db: sqlite3.Connection) -> list[QueueEntry]:
    """Return the queue in the order the claims came in, with any decision."""
    rows = db.execute(
        "SELECT claims.*, customers.name AS customer_name,"
        " json_extract(policies.data, '$.plan') AS plan,"
        " decisions.decision, decisions.payout, payments.amount AS paid FROM claims"
        " JOIN customers USING (customer_id)"
        " JOIN policies"
        " ON policies.policy_id = json_extract(claims.data, '$.policy_id')"
        " LEFT JOIN decisions USING (claim_id)"
        " LEFT JOIN payments USING (claim_id)"
        " ORDER BY submitted_on, claim_id"
    ).fetchall()
    return [
        QueueEntry.model_validate(
            {
                **fields(row),
                "plan": row["plan"],
                "decision": row["decision"],
                "payout": row["payout"],
                "paid": row["paid"],
            }
        )
        for row in rows
    ]


def get_claim(db: sqlite3.Connection, claim_id: str) -> Claim:
    """Return one claim with its decision, payment and sign-off."""
    row = db.execute(
        "SELECT claims.*, customers.name AS customer_name FROM claims"
        " JOIN customers USING (customer_id) WHERE claim_id = ?",
        (claim_id,),
    ).fetchone()
    if row is None:
        raise not_found("claim", claim_id)
    decision = db.execute(
        "SELECT * FROM decisions WHERE claim_id = ?", (claim_id,)
    ).fetchone()
    payment = db.execute(
        "SELECT * FROM payments WHERE claim_id = ?", (claim_id,)
    ).fetchone()
    sign_off = db.execute(
        "SELECT sign_offs.*, handlers.name AS handler_name FROM sign_offs"
        " JOIN handlers USING (handler_id) WHERE claim_id = ?",
        (claim_id,),
    ).fetchone()
    return Claim.model_validate(
        {
            **fields(row),
            "decision": dict(decision) if decision else None,
            "payment": dict(payment) if payment else None,
            "sign_off": dict(sign_off) if sign_off else None,
        }
    )


def setting(db: sqlite3.Connection, key: str) -> str:
    """Return one of the company's settings."""
    return db.execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()[0]

"""Load UnderCover's records from data/ into the database."""

import json
import sqlite3
from pathlib import Path
from typing import Any

from backend.db import connect

DATA = Path(__file__).parent.parent / "data"
TABLES = [
    "steps",
    "sign_offs",
    "payments",
    "decisions",
    "claims",
    "handlers",
    "policies",
    "customers",
    "add_ons",
    "plans",
    "settings",
]


def load(name: str) -> Any:
    """Read one JSON file from data/."""
    return json.loads((DATA / name).read_text(encoding="utf-8"))


def seed(connection: sqlite3.Connection) -> dict[str, int]:
    """Replace everything in the database with the seed data."""
    for table in TABLES:
        connection.execute(f"DELETE FROM {table}")  # noqa: S608
    company = load("company.json")
    connection.execute(
        "INSERT INTO settings VALUES ('payout_approval_limit', ?)",
        (str(company["payout_approval_limit"]),),
    )
    plans = load("plans.json")
    connection.execute(
        "INSERT INTO settings VALUES ('deductible_applies_to', ?)",
        (json.dumps(plans["deductible_applies_to"]),),
    )
    connection.executemany(
        "INSERT INTO plans VALUES (?, ?)",
        [(plan["plan"], json.dumps(plan)) for plan in plans["plans"]],
    )
    connection.executemany(
        "INSERT INTO add_ons VALUES (?, ?)",
        [(add_on["add_on"], json.dumps(add_on)) for add_on in plans["add_ons"]],
    )
    customers = load("customers.json")
    connection.executemany(
        "INSERT INTO customers VALUES (?, ?, ?)",
        [(c["customer_id"], c["name"], json.dumps(c)) for c in customers],
    )
    policies = load("policies.json")
    connection.executemany(
        "INSERT INTO policies VALUES (?, ?)",
        [(p["policy_id"], json.dumps(p)) for p in policies],
    )
    handlers = load("handlers.json")
    connection.executemany(
        "INSERT INTO handlers VALUES (?, ?, ?, ?)",
        [
            (h["handler_id"], h["name"], h["role"], h["can_approve_over_limit"])
            for h in handlers
        ],
    )
    claims = load("claims.json")
    connection.executemany(
        "INSERT INTO claims VALUES (?, ?, ?, 'waiting', ?)",
        [
            (c["claim_id"], c["customer_id"], c["submitted_on"], json.dumps(c))
            for c in claims
        ],
    )
    return {
        "claims": len(claims),
        "policies": len(policies),
        "customers": len(customers),
        "plans": len(plans["plans"]),
        "handlers": len(handlers),
    }


def seed_if_empty() -> None:
    """Seed the database if it has no claims yet."""
    with connect() as connection:
        if connection.execute("SELECT COUNT(*) FROM claims").fetchone()[0] == 0:
            seed(connection)


def main() -> None:
    """Reset the database to the seed data and say what was loaded."""
    connection = connect()
    with connection:
        counts = seed(connection)
    connection.close()
    print("Loaded " + ", ".join(f"{n} {name}" for name, n in counts.items()))


if __name__ == "__main__":
    main()

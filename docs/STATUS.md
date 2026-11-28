# Status

The claims pilot, in progress. See `docs/PLAN.md` for the phases.

## Built

- `backend/`: FastAPI and SQLite. The database file is `backend/undercover.db`, or the path in `UNDERCOVER_DB`. The backend seeds an empty database from `data/` when it starts, leaving out `data/evals/`. The read API: the queue, a claim, a policy with its plan and add-ons, a customer's claim history (name and earlier claims only), the policy wording, the agent's instructions (`backend/instructions.md`) and the handlers.
- `agent/`: the hello-world entry point `run(claim_id, thread_id)`.
- `dashboard/`: one page that shows whether the backend is up.
- `e2e/`: one test of that page.

## Run it

- `npm run dev` starts the backend on port 8000 and the dashboard on port 5173.
- `uv run -m backend.seed` resets the database to the seed data.
- `npm run check` runs every check.

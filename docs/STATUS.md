# Status

The claims pilot, in progress. See `docs/PLAN.md` for the phases.

## Built

- `backend/`: FastAPI and SQLite. The database file is `backend/undercover.db`, or the path in `UNDERCOVER_DB`. The backend seeds an empty database from `data/` when it starts, leaving out `data/evals/`. The read API: the queue, a claim, a policy with its plan and add-ons, a customer's claim history (name and earlier claims only), the policy wording, the agent's instructions (`backend/instructions.md`) and the handlers.
- The write API: start a claim, record and list the agent's steps, record a decision, pay a claim, sign off, and start the agent in the background. Claims move through `waiting`, `in_progress`, `waiting_for_signoff` and `decided`. A payment over the $1,000 approval limit is refused until a handler with authority signs off, and the sign-off releases the payment.
- `agent/`: the UnderCover Agent, LangChain's `create_agent` on OpenRouter. `run(claim_id, thread_id)` fetches its instructions from the backend, marks the claim in progress, reads the claim, policy, history and wording through the API, records a decision and pays an approval. Each tool call, tool result and message is posted to the backend as a step. A payment over $1,000 is refused by the backend and waits for sign-off.
- `dashboard/`: React in UnderCover's brand, with light and dark mode. The claims queue (`#/`), with a count of claims in each state, refreshing every five seconds; the agent's instructions, read only (`#/instructions`); and each claim in full (`#/claims/CLM-1001`): the claim, policy and documents, the decision with its reason, policy section and payment, the agent's steps (refreshed every two seconds while it works), a Run agent button, and a sign-off panel for payouts over the limit.
- `e2e/`: one test that the dashboard opens on the queue.

## Run it

- `npm run dev` starts the backend on port 8000 and the dashboard on port 5173.
- `uv run -m backend.seed` resets the database to the seed data.
- `uv run -m agent CLM-1001` runs the agent on one claim, and `uv run -m agent all` on every waiting claim. The backend must be running.
- `npm run check` runs every check.

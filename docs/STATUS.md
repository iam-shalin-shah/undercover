# Status

The claims pilot from `docs/SPEC.md` is built, following `docs/PLAN.md`.

## What's built

- `backend/`: FastAPI and SQLite. The database file is `backend/undercover.db`, or the path in `UNDERCOVER_DB`. The backend seeds an empty database from `data/` when it starts, leaving out `data/evals/`. Every operation has an `operation_id`, a one-line docstring and no optional inputs.
  - Reading: the queue, a claim with its decision, sign-off and payment, a policy with its plan and add-ons, a customer's claim history (name and earlier claims only), the policy wording, the agent's instructions (`backend/instructions.md`) and the handlers.
  - Writing: start a claim, record and list the agent's steps, record a decision, pay a claim, sign off, and start the agent in the background.
  - Claims move through `waiting`, `in_progress`, `waiting_for_signoff` and `decided`. A payment over the $1,000 approval limit is refused until a handler with authority signs off, and the sign-off releases the payment.
- `agent/`: the UnderCover Agent, LangChain's `create_agent` on OpenRouter, using `openai/gpt-6-luna` with low reasoning, or the model in `MODEL_NAME`. `run(claim_id, thread_id)` fetches its instructions from the backend, marks the claim in progress, reads the claim, policy, history and wording through the API, records a decision and pays an approval. Each tool call, tool result and message is posted to the backend as a step.
- `dashboard/`: React in UnderCover's brand, with light and dark mode.
  - The queue (`#/`): key figures (claimed, paid out, awaiting sign-off, approval rate), a decision mix bar, status filters with counts, search by claim, customer or place, and each claim's type, plan, place, status, decision, payout and amount paid. It refreshes every five seconds.
  - Each claim in full (`#/claims/CLM-1001`): a progress tracker from submitted to paid; the claim, policy and documents; a meter showing the payout against the amount claimed; the decision with its reason, policy section and payment; the agent's steps, refreshed every two seconds while it works; a Run agent button; and a sign-off panel for payouts over the limit.
  - The agent's instructions, read only (`#/instructions`).
- `e2e/`: Playwright tests of the queue, an approval under the limit, an approval over the limit with sign-off, a decline and the instructions page. They play the agent's part through the API, and run against their own backend on port 8001 (database `e2e/undercover-e2e.db`) and dashboard on port 5174, so they never touch the dev database.

## Run it

- `npm run dev` starts the backend on port 8000 and the dashboard on http://localhost:5173.
- Open a claim and press Run agent, or from a second terminal:
  - `uv run -m agent CLM-1001` runs the agent on one claim
  - `uv run -m agent all` runs it on every waiting claim
- `uv run -m backend.seed` resets the database to the seed data.
- `npm run check` runs every check.

## Not built yet

- Scoring the agent against the handlers' decisions in `data/evals/`.
- The claims manual, sign-in, real payments and messages to customers, which the spec leaves out of the pilot.

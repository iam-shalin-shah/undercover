# Week 1 Day 3: my build of the pilot

Week 1 Day 3 has no lab notebook: the day's work is the pilot itself, built by a coding agent from the documents in `docs/`. This build is on the git branch `week1day3-ss`.

## Where it lives

| Folder | What's in it |
|---|---|
| `backend/` | FastAPI and SQLite: the claims, policies, customers and handlers, and the rule that a payout over $1,000 waits for a handler's sign-off |
| `agent/` | The UnderCover Agent: reads a claim through the backend's API, approves, declines or refers it, works out the payout and explains the decision |
| `dashboard/` | React: the claims queue with each claim's status and decision, each claim in full with the agent's steps, sign-off, and the agent's instructions |
| `e2e/` | Playwright tests of the whole flow |
| `docs/PLAN.md` | The plan, in six phases, every success criterion ticked |
| `docs/STATUS.md` | What's built and how to run it |

## Run it

```
git checkout week1day3-ss
uv sync
npm install
npm run dev
```

Then open http://localhost:5173. `uv run -m agent all` runs the agent on every waiting claim, and `uv run -m backend.seed` resets the queue. `npm run check` runs every check.

## What it did on the queue

On the 25 claims, with `openai/gpt-6-luna`: 15 approved, 6 declined and 4 referred. Every approval of $1,000 or less was paid; the two over $1,000 waited for a handler's sign-off, because the backend refuses the payment even when the agent tries to pay.

## What I learned along the way

- Put the business rule in the backend, not the prompt. The agent tried to pay a $3,750 claim; the backend refused it until a handler signed off.
- FastAPI runs background tasks before the request's database connection commits, so the agent hit "database is locked" until `run_agent` committed first. A test now catches it.
- The agent guessed a policy id from the claim id until the instructions said to read the claim first.

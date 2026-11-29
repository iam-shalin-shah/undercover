import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Claim, Step } from "./api";
import { ClaimPage } from "./ClaimPage";
import {
  HANDLERS,
  POLICY,
  claim,
  failure,
  step,
  stubApi,
  type Routes,
} from "./testing";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const CLAIM_URL = "GET /api/claims/CLM-1001";
const STEPS_URL = "GET /api/claims/CLM-1001/steps";

const APPROVED = claim({
  status: "decided",
  decision: {
    decision: "approve",
    payout: 420,
    reason: "The delay is covered. $245 + $95 + $80 = $420.",
    policy_section: "Section 3, Trip Delay",
    decided_at: "2026-11-28T17:17:51+00:00",
  },
  payment: { amount: 420, paid_at: "2026-11-28T17:17:55+00:00" },
});

const OVER_LIMIT = claim({
  status: "waiting_for_signoff",
  amount_claimed: 3800,
  decision: {
    decision: "approve",
    payout: 1250,
    reason: "Covered medical costs.",
    policy_section: "Section 7, Emergency Medical",
    decided_at: "2026-11-28T17:17:51+00:00",
  },
});

function routes(current: Claim, steps: Step[] = [], extra: Routes = {}) {
  return {
    [CLAIM_URL]: current,
    [STEPS_URL]: steps,
    "GET /api/policies/POL-2001": POLICY,
    "GET /api/handlers": HANDLERS,
    ...extra,
  };
}

function panel(name: string): HTMLElement {
  return screen.getByRole("region", { name });
}

it("shows the claim in full", async () => {
  stubApi(routes(claim()));
  render(<ClaimPage claimId="CLM-1001" />);
  await screen.findByRole("heading", { name: "CLM-1001" });
  const details = panel("Claim");
  expect(within(details).getAllByText("Maya Patel")).toHaveLength(2);
  expect(within(details).getByText(/UnderCover Premium/)).toBeDefined();
  expect(within(details).getByText("None")).toBeDefined();
  expect(
    within(details).getByText("My flight home from Rome was canceled."),
  ).toBeDefined();
  expect(within(details).getByText("Airport hotel")).toBeDefined();
  expect(within(details).getByText("$420.00")).toBeDefined();
  expect(within(details).getByText("Hotel receipt")).toBeDefined();
  expect(within(panel("Decision")).getByText("No decision yet.")).toBeDefined();
  expect(
    within(panel("Agent's steps")).getByText(
      "The agent hasn't worked on this claim yet.",
    ),
  ).toBeDefined();
});

it("lists the add-ons a policy has", async () => {
  stubApi({
    ...routes(claim()),
    "GET /api/policies/POL-2001": {
      ...POLICY,
      add_ons: [{ add_on: "electronics_plus", name: "Electronics Plus" }],
    },
  });
  render(<ClaimPage claimId="CLM-1001" />);
  expect(await screen.findByText("Electronics Plus")).toBeDefined();
});

it("shows an approval with its payment", async () => {
  stubApi(routes(APPROVED));
  render(<ClaimPage claimId="CLM-1001" />);
  await screen.findByText("Approved");
  const decision = panel("Decision");
  expect(within(decision).getByText("$420.00")).toBeDefined();
  expect(
    within(decision).getByText(
      "The delay is covered. $245 + $95 + $80 = $420.",
    ),
  ).toBeDefined();
  expect(within(decision).getByText("Section 3, Trip Delay")).toBeDefined();
  expect(
    within(decision).getByText("Paid $420.00 on 2026-11-28 17:17:55 UTC"),
  ).toBeDefined();
  expect(screen.queryByRole("button", { name: /Run agent/ })).toBeNull();
});

it("shows an approval that hasn't been paid", async () => {
  stubApi(routes({ ...APPROVED, payment: null }));
  render(<ClaimPage claimId="CLM-1001" />);
  expect(await screen.findByText("Not paid yet.")).toBeDefined();
});

it("shows a decline with no payment line", async () => {
  stubApi(
    routes(
      claim({
        status: "decided",
        decision: {
          decision: "decline",
          payout: 0,
          reason: "Not covered.",
          policy_section: "Section 9",
          decided_at: "2026-11-28T17:17:51+00:00",
        },
      }),
    ),
  );
  render(<ClaimPage claimId="CLM-1001" />);
  expect(await screen.findByText("Declined")).toBeDefined();
  expect(screen.queryByText(/Paid|Not paid/)).toBeNull();
});

it("shows the agent's steps", async () => {
  stubApi(
    routes(claim(), [
      step(),
      step({ id: 2, kind: "tool_result", title: "Result of get_claim" }),
      step({ id: 3, kind: "message", title: "Agent", detail: "Approved." }),
    ]),
  );
  render(<ClaimPage claimId="CLM-1001" />);
  const items = await within(
    await screen.findByRole("region", { name: "Agent's steps" }),
  ).findAllByRole("listitem");
  expect(
    items.map((item) => item.querySelector("summary")?.textContent),
  ).toEqual([
    "Tool callCalls get_claim",
    "ResultResult of get_claim",
    "MessageAgent",
  ]);
  expect(items[2]?.querySelector("details")?.open).toBe(true);
  expect(items[0]?.querySelector("details")?.open).toBe(false);
});

it("runs the agent and follows its steps while it works", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const api = routes(claim(), [], { "POST /api/claims/CLM-1001/run": {} });
  const fetchMock = stubApi(api);
  render(<ClaimPage claimId="CLM-1001" />);
  const button = await screen.findByRole("button", { name: "Run agent" });
  api[CLAIM_URL] = claim({ status: "in_progress" });
  fireEvent.click(button);
  expect(
    await screen.findByText("The agent is working on this claim."),
  ).toBeDefined();
  expect(fetchMock).toHaveBeenCalledWith("/api/claims/CLM-1001/run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  api[STEPS_URL] = [step()];
  await vi.advanceTimersByTimeAsync(2000);
  expect(await screen.findByText("Calls get_claim")).toBeDefined();
  api[CLAIM_URL] = APPROVED;
  await vi.advanceTimersByTimeAsync(2000);
  expect(await screen.findByText("Approved")).toBeDefined();
  const calls = fetchMock.mock.calls.length;
  await vi.advanceTimersByTimeAsync(4000);
  expect(fetchMock.mock.calls).toHaveLength(calls);
});

it("says when the agent can't be started", async () => {
  stubApi(
    routes(claim({ status: "in_progress" }), [], {
      "POST /api/claims/CLM-1001/run": failure(
        409,
        "CLM-1001 is decided, so it can't be run",
      ),
    }),
  );
  render(<ClaimPage claimId="CLM-1001" />);
  fireEvent.click(
    await screen.findByRole("button", { name: "Run agent again" }),
  );
  expect((await screen.findByRole("alert")).textContent).toBe(
    "CLM-1001 is decided, so it can't be run",
  );
});

it("signs off a payout over the limit", async () => {
  const signedOff = {
    ...OVER_LIMIT,
    status: "decided" as const,
    sign_off: {
      handler_id: "HND-02",
      handler_name: "Marcus Oyelaran",
      signed_at: "2026-11-28T18:00:00+00:00",
    },
    payment: { amount: 1250, paid_at: "2026-11-28T18:00:00+00:00" },
  };
  const api = routes(OVER_LIMIT, [], {
    "POST /api/claims/CLM-1001/sign-off": signedOff,
  });
  const fetchMock = stubApi(api);
  render(<ClaimPage claimId="CLM-1001" />);
  expect(
    await screen.findByText("The payment waits for a handler's sign-off."),
  ).toBeDefined();
  const signOff = panel("Sign-off");
  await within(signOff).findByRole("option", { name: "Marcus Oyelaran" });
  fireEvent.change(within(signOff).getByLabelText("Handler"), {
    target: { value: "HND-02" },
  });
  api[CLAIM_URL] = signedOff;
  fireEvent.click(
    within(signOff).getByRole("button", { name: "Sign off and pay" }),
  );
  expect(
    await screen.findByText("Paid $1,250.00 on 2026-11-28 18:00:00 UTC"),
  ).toBeDefined();
  expect(screen.getByText(/Marcus Oyelaran,/)).toBeDefined();
  expect(screen.queryByRole("region", { name: "Sign-off" })).toBeNull();
  expect(fetchMock).toHaveBeenCalledWith(
    "/api/claims/CLM-1001/sign-off",
    expect.objectContaining({ body: JSON.stringify({ handler_id: "HND-02" }) }),
  );
});

it("shows why a handler can't sign off", async () => {
  stubApi(
    routes(OVER_LIMIT, [], {
      "POST /api/claims/CLM-1001/sign-off": failure(
        403,
        "Dana Whitfield can't sign off payouts over the approval limit",
      ),
    }),
  );
  render(<ClaimPage claimId="CLM-1001" />);
  const button = await screen.findByRole("button", {
    name: "Sign off and pay",
  });
  await screen.findByRole("option", { name: "Dana Whitfield" });
  fireEvent.click(button);
  expect((await screen.findByRole("alert")).textContent).toBe(
    "Dana Whitfield can't sign off payouts over the approval limit",
  );
});

it("says when the claim can't be loaded", async () => {
  stubApi({});
  render(<ClaimPage claimId="CLM-1001" />);
  expect((await screen.findByRole("alert")).textContent).toBe(
    "Could not load CLM-1001: No GET /api/claims/CLM-1001",
  );
});

function stages() {
  return within(screen.getByRole("list", { name: "Progress" }))
    .getAllByRole("listitem")
    .map((item) => `${item.className}:${item.textContent}`);
}

it("tracks a paid approval to the end, with its payout meter", async () => {
  stubApi(routes(APPROVED));
  render(<ClaimPage claimId="CLM-1001" />);
  await screen.findByText("Approved");
  expect(stages()).toEqual([
    "done:✓Submitted",
    "done:✓Agent decided",
    "done:✓Paid",
  ]);
  expect(
    screen.getByRole("img", { name: "Paying 100% of the amount claimed" }),
  ).toBeDefined();
  expect(screen.getByText("100% of $420.00 claimed")).toBeDefined();
});

it("marks the sign-off as the current stage", async () => {
  stubApi(routes(OVER_LIMIT));
  render(<ClaimPage claimId="CLM-1001" />);
  await screen.findByText("Approved");
  expect(stages()).toEqual([
    "done:✓Submitted",
    "done:✓Agent decided",
    "current:3Signed off",
    ":4Paid",
  ]);
  expect(screen.getByText("33% of $3,800.00 claimed")).toBeDefined();
});

it("closes a decline without a payment stage", async () => {
  stubApi(
    routes(
      claim({
        status: "decided",
        decision: {
          decision: "refer",
          payout: 0,
          reason: "Needs a handler.",
          policy_section: "Section 11",
          decided_at: "2026-11-28T17:17:51+00:00",
        },
      }),
      [step()],
    ),
  );
  render(<ClaimPage claimId="CLM-1001" />);
  await screen.findByText("Referred");
  expect(stages()).toEqual([
    "done:✓Submitted",
    "done:✓Agent decided",
    "done:✓Closed",
  ]);
  expect(screen.getByText("1 step")).toBeDefined();
  expect(screen.queryByRole("img")).toBeNull();
});

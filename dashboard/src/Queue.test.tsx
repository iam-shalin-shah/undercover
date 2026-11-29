import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Queue } from "./Queue";
import { entry, failure, stubApi } from "./testing";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const CLAIMS = [
  entry(),
  entry({
    claim_id: "CLM-1003",
    customer_name: "Aiko Tanaka",
    claim_type: "emergency_medical",
    incident_location: "Lisbon, Portugal",
    plan: "first",
    amount_claimed: 3800,
    status: "waiting_for_signoff",
    decision: "approve",
    payout: 3750,
  }),
  entry({
    claim_id: "CLM-1004",
    status: "decided",
    decision: "approve",
    payout: 420,
    paid: 420,
  }),
  entry({
    claim_id: "CLM-1005",
    customer_name: "Oliver Grant",
    status: "decided",
    decision: "decline",
    payout: 0,
  }),
];

async function rows() {
  await screen.findByRole("columnheader", { name: "Paid" });
  return screen.getAllByRole("row").slice(1);
}

function claimIds() {
  return screen
    .getAllByRole("link", { name: /^CLM-/ })
    .map((link) => link.textContent);
}

it("shows each claim with its details, decision and payment", async () => {
  stubApi({ "GET /api/claims": CLAIMS });
  render(<Queue />);
  const [waiting, overLimit, paid] = (await rows()) as [
    HTMLElement,
    HTMLElement,
    HTMLElement,
  ];
  expect(
    within(overLimit)
      .getByRole("link", { name: "CLM-1003" })
      .getAttribute("href"),
  ).toBe("#/claims/CLM-1003");
  expect(within(overLimit).getByText("Emergency medical")).toBeDefined();
  expect(within(overLimit).getByText("First plan")).toBeDefined();
  expect(within(overLimit).getByText("Lisbon, Portugal")).toBeDefined();
  expect(within(overLimit).getByText("Waiting for sign-off")).toBeDefined();
  expect(within(overLimit).getByText("Approved").className).toBe(
    "chip verdict-approve",
  );
  expect(within(overLimit).getByText("$3,750.00")).toBeDefined();
  expect(within(waiting).getByText("Not yet")).toBeDefined();
  expect(within(paid).getAllByText("$420.00")).toHaveLength(3);
});

it("sums up the queue", async () => {
  stubApi({ "GET /api/claims": CLAIMS });
  render(<Queue />);
  const kpis = await screen.findByRole("list", { name: "Key figures" });
  expect(
    within(kpis)
      .getAllByRole("listitem")
      .map((item) => item.textContent),
  ).toEqual([
    "Claimed$5,060.004 claims in the queue",
    "Paid out$420.001 claims paid",
    "Awaiting sign-off$3,750.001 over the $1,000.00 limit",
    "Approval rate67%3 decided by the agent",
  ]);
});

it("shows the decision mix", async () => {
  stubApi({ "GET /api/claims": CLAIMS });
  render(<Queue />);
  const mix = await screen.findByRole("region", { name: "Decision mix" });
  expect(
    within(mix)
      .getAllByRole("listitem")
      .map((item) => item.textContent),
  ).toEqual(["Approved 2", "Declined 1", "Referred 0", "Undecided 1"]);
});

it("filters by status", async () => {
  stubApi({ "GET /api/claims": CLAIMS });
  render(<Queue />);
  await rows();
  const decided = screen.getByRole("button", { name: /^Decided/ });
  expect(decided.textContent).toBe("Decided2");
  fireEvent.click(decided);
  expect(decided.getAttribute("aria-pressed")).toBe("true");
  expect(claimIds()).toEqual(["CLM-1004", "CLM-1005"]);
  fireEvent.click(screen.getByRole("button", { name: /^All/ }));
  expect(claimIds()).toHaveLength(4);
});

it("searches by claim, customer or place", async () => {
  stubApi({ "GET /api/claims": CLAIMS });
  render(<Queue />);
  await rows();
  const search = screen.getByRole("searchbox", { name: "Search claims" });
  fireEvent.change(search, { target: { value: "lisbon" } });
  expect(claimIds()).toEqual(["CLM-1003"]);
  fireEvent.change(search, { target: { value: "nobody" } });
  expect(screen.getByText("No claims match.")).toBeDefined();
});

it("shows no approval rate before any decision", async () => {
  stubApi({ "GET /api/claims": [entry()] });
  render(<Queue />);
  const kpis = await screen.findByRole("list", { name: "Key figures" });
  expect(within(kpis).getByText("-")).toBeDefined();
});

it("refreshes every five seconds", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const fetchMock = stubApi({ "GET /api/claims": CLAIMS });
  render(<Queue />);
  await screen.findByText("CLM-1001");
  expect(fetchMock).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(5000);
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it("says when the queue can't be loaded", async () => {
  stubApi({ "GET /api/claims": failure(500, "Database locked") });
  render(<Queue />);
  expect((await screen.findByRole("alert")).textContent).toBe(
    "Could not load the queue: Database locked",
  );
});

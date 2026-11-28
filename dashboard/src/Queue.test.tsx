import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Queue } from "./Queue";
import { failure, stubApi, summary } from "./testing";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const CLAIMS = [
  summary(),
  summary({
    claim_id: "CLM-1003",
    customer_name: "Ana Ruiz",
    claim_type: "emergency_medical",
    amount_claimed: 3800,
    status: "waiting_for_signoff",
  }),
  summary({ claim_id: "CLM-1004", status: "decided" }),
];

it("shows each claim with where it stands", async () => {
  stubApi({ "GET /api/claims": CLAIMS });
  render(<Queue />);
  const link = await screen.findByRole("link", { name: "CLM-1003" });
  expect(link.getAttribute("href")).toBe("#/claims/CLM-1003");
  const row = screen.getAllByRole("row")[2];
  expect(within(row).getByText("Ana Ruiz")).toBeDefined();
  expect(within(row).getByText("Emergency medical")).toBeDefined();
  expect(within(row).getByText("$3,800.00")).toBeDefined();
  expect(within(row).getByText("Waiting for sign-off").className).toBe(
    "chip status-waiting_for_signoff",
  );
});

it("counts the claims in each state", async () => {
  stubApi({ "GET /api/claims": CLAIMS });
  render(<Queue />);
  const counts = await screen.findByRole("list", { name: "Claims by status" });
  expect(
    within(counts)
      .getAllByRole("listitem")
      .map((item) => item.textContent),
  ).toEqual(["1Waiting", "0In progress", "1Waiting for sign-off", "1Decided"]);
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

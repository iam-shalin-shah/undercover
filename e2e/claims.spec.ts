import { expect, test, type APIRequestContext } from "@playwright/test";

// These tests play the agent's part through the API, so no model is called.

async function decide(
  request: APIRequestContext,
  claimId: string,
  decision: string,
  payout: number,
  reason: string,
) {
  expect((await request.post(`/api/claims/${claimId}/start`)).ok()).toBe(true);
  for (const step of [
    { kind: "tool_call", title: "Calls get_claim", detail: "{}" },
    { kind: "message", title: "Agent", detail: reason },
  ]) {
    const response = await request.post(`/api/claims/${claimId}/steps`, {
      data: { ...step, thread_id: "e2e" },
    });
    expect(response.ok()).toBe(true);
  }
  const response = await request.post(`/api/claims/${claimId}/decision`, {
    data: { decision, payout, reason, policy_section: "Section 3, Trip Delay" },
  });
  expect(response.ok()).toBe(true);
}

test("the queue lists all 25 claims", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: /^CLM-/ })).toHaveCount(25);
});

test("an approval under the limit is decided and paid", async ({
  page,
  request,
}) => {
  await decide(request, "CLM-1001", "approve", 420, "The delay is covered.");
  const payment = await request.post("/api/claims/CLM-1001/payment", {
    data: { amount: 420 },
  });
  expect(payment.ok()).toBe(true);
  await page.goto("/#/claims/CLM-1001");
  const decision = page.getByRole("region", { name: "Decision" });
  await expect(decision.getByText("Approved")).toBeVisible();
  await expect(decision.getByText(/^Paid \$420\.00 on /)).toBeVisible();
  const steps = page.getByRole("region", { name: "Agent's steps" });
  await expect(steps.getByText("Calls get_claim")).toBeVisible();
  await expect(page.locator(".claim-head .chip")).toHaveText("Decided");
  await page.goto("/");
  const row = page.getByRole("row", { name: /CLM-1001/ });
  await expect(row.locator("td.decision")).toHaveText("Approved$420.00");
});

test("an approval over the limit waits for a handler's sign-off", async ({
  page,
  request,
}) => {
  await decide(request, "CLM-1016", "approve", 1250, "Covered medical costs.");
  const payment = await request.post("/api/claims/CLM-1016/payment", {
    data: { amount: 1250 },
  });
  expect(payment.status()).toBe(409);
  await page.goto("/#/claims/CLM-1016");
  await expect(
    page.getByText("The payment waits for a handler's sign-off."),
  ).toBeVisible();
  const signOff = page.getByRole("region", { name: "Sign-off" });
  await signOff.getByLabel("Handler").selectOption("HND-01");
  await signOff.getByRole("button", { name: "Sign off and pay" }).click();
  await expect(page.getByText(/^Paid \$1,250\.00 on /)).toBeVisible();
  await expect(page.getByText(/^Dana Whitfield,/)).toBeVisible();
  await expect(signOff).toBeHidden();
});

test("a decline shows its reason", async ({ page, request }) => {
  await decide(
    request,
    "CLM-1004",
    "decline",
    0,
    "The wording does not cover this.",
  );
  await page.goto("/#/claims/CLM-1004");
  const decision = page.getByRole("region", { name: "Decision" });
  await expect(decision.getByText("Declined")).toBeVisible();
  await expect(
    decision.getByText("The wording does not cover this."),
  ).toBeVisible();
});

test("the agent's instructions are on their own page", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Agent instructions" }).click();
  await expect(
    page.getByRole("heading", { name: "Agent instructions" }),
  ).toBeVisible();
  await expect(page.getByLabel("Agent instructions")).toContainText(
    "You are the UnderCover Agent.",
  );
});

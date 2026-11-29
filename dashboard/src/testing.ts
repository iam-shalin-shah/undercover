import { vi } from "vitest";
import type {
  Claim,
  ClaimSummary,
  Handler,
  Policy,
  QueueEntry,
  Step,
} from "./api";

export type Routes = Record<string, unknown>;

export function failure(status: number, detail: string): Response {
  return new Response(JSON.stringify({ detail }), { status });
}

export function stubApi(routes: Routes) {
  const fetchMock = vi.fn((input: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${input}`;
    const body = routes[key];
    if (body instanceof Response) return Promise.resolve(body);
    if (body === undefined) return Promise.resolve(failure(404, `No ${key}`));
    return Promise.resolve(new Response(JSON.stringify(body)));
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

export function summary(overrides: Partial<ClaimSummary> = {}): ClaimSummary {
  return {
    claim_id: "CLM-1001",
    customer_name: "Maya Patel",
    claim_type: "trip_delay",
    summary: "Flight home canceled",
    amount_claimed: 420,
    submitted_on: "2026-06-24",
    status: "waiting",
    ...overrides,
  };
}

export function entry(overrides: Partial<QueueEntry> = {}): QueueEntry {
  return {
    ...summary(),
    incident_location: "Rome, Italy",
    plan: "premium",
    decision: null,
    payout: null,
    paid: null,
    ...overrides,
  };
}

export function claim(overrides: Partial<Claim> = {}): Claim {
  return {
    ...summary(),
    policy_id: "POL-2001",
    customer_id: "CUS-3001",
    incident_date: "2026-06-18",
    incident_location: "Rome, Italy",
    story: "My flight home from Rome was canceled.",
    items: [
      { description: "Airport hotel", category: "accommodation", amount: 245 },
      { description: "Dinner and breakfast", category: "meals", amount: 95 },
      { description: "Taxis", category: "transport", amount: 80 },
    ],
    documents: [
      {
        name: "Hotel receipt",
        type: "receipt",
        content: "One night, $245.00.",
      },
    ],
    decision: null,
    payment: null,
    sign_off: null,
    ...overrides,
  };
}

export const POLICY: Policy = {
  policy_id: "POL-2001",
  plan: { plan: "premium", name: "UnderCover Premium" },
  add_ons: [],
  purchased_on: "2026-04-22",
  trip: {
    destination: "Rome, Italy",
    departs_on: "2026-06-10",
    returns_on: "2026-06-18",
    trip_cost: 3100,
  },
  travelers: ["Maya Patel"],
};

export const HANDLERS: Handler[] = [
  {
    handler_id: "HND-01",
    name: "Dana Whitfield",
    role: "Senior Claims Handler",
    can_approve_over_limit: true,
  },
  {
    handler_id: "HND-02",
    name: "Marcus Oyelaran",
    role: "Claims Handler",
    can_approve_over_limit: true,
  },
];

export function step(overrides: Partial<Step> = {}): Step {
  return {
    id: 1,
    thread_id: "t1",
    kind: "tool_call",
    title: "Calls get_claim",
    detail: JSON.stringify({ claim_id: "CLM-1001" }),
    created_at: "2026-11-28T17:17:40+00:00",
    ...overrides,
  };
}

export type Status =
  "waiting" | "in_progress" | "waiting_for_signoff" | "decided";
export type Verdict = "approve" | "decline" | "refer";
export type StepKind = "tool_call" | "tool_result" | "message";

export interface ClaimSummary {
  claim_id: string;
  customer_name: string;
  claim_type: string;
  summary: string;
  amount_claimed: number;
  submitted_on: string;
  status: Status;
}

export interface QueueEntry extends ClaimSummary {
  incident_location: string;
  plan: string;
  decision: Verdict | null;
  payout: number | null;
  paid: number | null;
}

export interface Item {
  description: string;
  category: string;
  amount: number;
}

export interface ClaimDocument {
  name: string;
  type: string;
  content: string;
}

export interface Decision {
  decision: Verdict;
  payout: number;
  reason: string;
  policy_section: string;
  decided_at: string;
}

export interface Payment {
  amount: number;
  paid_at: string;
}

export interface SignOff {
  handler_id: string;
  handler_name: string;
  signed_at: string;
}

export interface Claim extends ClaimSummary {
  policy_id: string;
  customer_id: string;
  incident_date: string;
  incident_location: string;
  story: string;
  items: Item[];
  documents: ClaimDocument[];
  decision: Decision | null;
  payment: Payment | null;
  sign_off: SignOff | null;
}

export interface Policy {
  policy_id: string;
  plan: { plan: string; name: string };
  add_ons: { add_on: string; name: string }[];
  purchased_on: string;
  trip: {
    destination: string;
    departs_on: string;
    returns_on: string;
    trip_cost: number;
  };
  travelers: string[];
}

export interface Step {
  id: number;
  thread_id: string;
  kind: StepKind;
  title: string;
  detail: string;
  created_at: string;
}

export interface Handler {
  handler_id: string;
  name: string;
  role: string;
  can_approve_over_limit: boolean;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  if (!response.ok) {
    const body = (await response.json()) as { detail: string };
    throw new Error(body.detail);
  }
  return (await response.json()) as T;
}

function post<T>(path: string, body: object): Promise<T> {
  return request<T>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export const api = {
  claims: () => request<QueueEntry[]>("/api/claims"),
  claim: (claimId: string) => request<Claim>(`/api/claims/${claimId}`),
  steps: (claimId: string) => request<Step[]>(`/api/claims/${claimId}/steps`),
  policy: (policyId: string) => request<Policy>(`/api/policies/${policyId}`),
  handlers: () => request<Handler[]>("/api/handlers"),
  instructions: async () =>
    (await request<{ text: string }>("/api/agent/instructions")).text,
  run: (claimId: string) => post<object>(`/api/claims/${claimId}/run`, {}),
  signOff: (claimId: string, handlerId: string) =>
    post<Claim>(`/api/claims/${claimId}/sign-off`, { handler_id: handlerId }),
};

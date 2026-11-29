"""The shapes of the API's requests and responses."""

from typing import Literal

from pydantic import BaseModel, Field

Status = Literal["waiting", "in_progress", "waiting_for_signoff", "decided"]
Verdict = Literal["approve", "decline", "refer"]
StepKind = Literal["tool_call", "tool_result", "message"]


class Item(BaseModel):
    description: str
    category: str
    amount: float


class Document(BaseModel):
    name: str
    type: str
    content: str


class Decision(BaseModel):
    decision: Verdict
    payout: float
    reason: str
    policy_section: str
    decided_at: str


class Payment(BaseModel):
    amount: float
    paid_at: str


class SignOff(BaseModel):
    handler_id: str
    handler_name: str
    signed_at: str


class ClaimSummary(BaseModel):
    claim_id: str
    customer_name: str
    claim_type: str
    summary: str
    amount_claimed: float
    submitted_on: str
    status: Status


class QueueEntry(ClaimSummary):
    incident_location: str
    plan: str
    decision: Verdict | None
    payout: float | None
    paid: float | None


class Claim(ClaimSummary):
    policy_id: str
    customer_id: str
    incident_date: str
    incident_location: str
    story: str
    items: list[Item]
    documents: list[Document]
    decision: Decision | None
    payment: Payment | None
    sign_off: SignOff | None


class Plan(BaseModel):
    plan: str
    name: str
    trip_cancellation_max: float
    trip_delay_waiting_hours: int
    trip_delay_max: float
    baggage_delay_waiting_hours: int
    baggage_delay_max: float
    baggage_max: float
    per_item_limit: float
    passport_max: float
    emergency_medical_max: float
    deductible: float
    deductible_applies_to: list[str]


class AddOn(BaseModel):
    add_on: str
    name: str
    effect: str
    electronics_per_item_limit: float | None = None


class Trip(BaseModel):
    destination: str
    departs_on: str
    returns_on: str
    trip_cost: float


class Policy(BaseModel):
    policy_id: str
    customer_id: str
    plan: Plan
    add_ons: list[AddOn]
    purchased_on: str
    sold_through: str
    trip: Trip
    travelers: list[str]
    status: str


class PreviousClaim(BaseModel):
    claim_id: str
    filed_on: str
    incident_date: str
    claim_type: str
    summary: str
    outcome: str
    amount_paid: float


class ClaimHistory(BaseModel):
    customer_id: str
    name: str
    previous_claims: list[PreviousClaim]


class Text(BaseModel):
    text: str


class Handler(BaseModel):
    handler_id: str
    name: str
    role: str
    can_approve_over_limit: bool


class StepIn(BaseModel):
    thread_id: str = Field(min_length=1)
    kind: StepKind
    title: str = Field(min_length=1)
    detail: str


class Step(StepIn):
    id: int
    claim_id: str
    created_at: str


class DecisionIn(BaseModel):
    decision: Verdict
    payout: float = Field(ge=0)
    reason: str = Field(min_length=1)
    policy_section: str = Field(min_length=1)


class PaymentIn(BaseModel):
    amount: float = Field(gt=0)


class SignOffIn(BaseModel):
    handler_id: str = Field(min_length=1)


class RunStarted(BaseModel):
    claim_id: str
    thread_id: str

import type { Claim, Policy, Step, StepKind } from "./api";
import { VerdictChip } from "./Chips";
import { label, money, percent, timestamp } from "./format";

const STEP_KINDS: Record<StepKind, string> = {
  tool_call: "Tool call",
  tool_result: "Result",
  message: "Message",
};

export function ClaimDetails({
  claim,
  policy,
}: Readonly<{ claim: Claim; policy: Policy }>) {
  const total = claim.items.reduce((sum, item) => sum + item.amount, 0);
  return (
    <section className="panel" aria-label="Claim">
      <h2>The claim</h2>
      <dl className="facts">
        <dt>Customer</dt>
        <dd>{claim.customer_name}</dd>
        <dt>Type</dt>
        <dd>{label(claim.claim_type)}</dd>
        <dt>Policy</dt>
        <dd>
          <span className="mono">{policy.policy_id}</span>, {policy.plan.name}
        </dd>
        <dt>Add-ons</dt>
        <dd>
          {policy.add_ons.map((addOn) => addOn.name).join(", ") || "None"}
        </dd>
        <dt>Bought</dt>
        <dd className="mono">{policy.purchased_on}</dd>
        <dt>Trip</dt>
        <dd>
          {policy.trip.destination},{" "}
          <span className="mono">
            {policy.trip.departs_on} to {policy.trip.returns_on}
          </span>
          , costing <span className="mono">{money(policy.trip.trip_cost)}</span>
        </dd>
        <dt>Travelers</dt>
        <dd>{policy.travelers.join(", ")}</dd>
        <dt>Incident</dt>
        <dd>
          <span className="mono">{claim.incident_date}</span>,{" "}
          {claim.incident_location}
        </dd>
        <dt>Submitted</dt>
        <dd className="mono">{claim.submitted_on}</dd>
      </dl>
      <h3>The customer's story</h3>
      <p className="story">{claim.story}</p>
      <h3>Items claimed</h3>
      <table>
        <thead>
          <tr>
            <th>Item</th>
            <th>Category</th>
            <th className="amount">Amount</th>
          </tr>
        </thead>
        <tbody>
          {claim.items.map((item) => (
            <tr key={item.description}>
              <td>{item.description}</td>
              <td>{label(item.category)}</td>
              <td className="amount mono">{money(item.amount)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th colSpan={2}>Total claimed</th>
            <td className="amount mono">{money(total)}</td>
          </tr>
        </tfoot>
      </table>
      <h3>Documents</h3>
      {claim.documents.map((document) => (
        <article key={document.name} className="document">
          <strong>{document.name}</strong>{" "}
          <span className="note">{label(document.type)}</span>
          <p>{document.content}</p>
        </article>
      ))}
    </section>
  );
}

function PaymentState({ claim }: Readonly<{ claim: Claim }>) {
  if (claim.payment)
    return (
      <p className="payment-state">
        Paid {money(claim.payment.amount)} on {timestamp(claim.payment.paid_at)}
      </p>
    );
  if (claim.status === "waiting_for_signoff")
    return (
      <p className="payment-state waiting">
        The payment waits for a handler's sign-off.
      </p>
    );
  return <p className="payment-state waiting">Not paid yet.</p>;
}

export function DecisionPanel({ claim }: Readonly<{ claim: Claim }>) {
  const { decision } = claim;
  return (
    <section className="panel" aria-label="Decision">
      <h2>Decision</h2>
      {decision ? (
        <>
          <div className="decision-head">
            <VerdictChip verdict={decision.decision} />
            <span className="payout">{money(decision.payout)}</span>
          </div>
          {decision.decision === "approve" && (
            <PayoutMeter
              payout={decision.payout}
              claimed={claim.amount_claimed}
            />
          )}
          <p>{decision.reason}</p>
          <dl className="facts">
            <dt>Policy section</dt>
            <dd>{decision.policy_section}</dd>
            <dt>Decided</dt>
            <dd className="mono">{timestamp(decision.decided_at)}</dd>
            {claim.sign_off && (
              <>
                <dt>Signed off</dt>
                <dd>
                  {claim.sign_off.handler_name},{" "}
                  <span className="mono">
                    {timestamp(claim.sign_off.signed_at)}
                  </span>
                </dd>
              </>
            )}
          </dl>
          {decision.decision === "approve" && <PaymentState claim={claim} />}
        </>
      ) : (
        <p className="note">No decision yet.</p>
      )}
    </section>
  );
}

export function StepList({ steps }: Readonly<{ steps: Step[] }>) {
  return (
    <section className="panel" aria-label="Agent's steps">
      <h2>
        What the agent did{" "}
        {steps.length > 0 && (
          <span className="count-badge">
            {steps.length} {steps.length === 1 ? "step" : "steps"}
          </span>
        )}
      </h2>
      {steps.length === 0 ? (
        <p className="note">The agent hasn't worked on this claim yet.</p>
      ) : (
        <ol className="steps">
          {steps.map((step) => (
            <li key={step.id} className={`step step-${step.kind}`}>
              <details open={step.kind === "message"}>
                <summary>
                  <span className="step-kind">{STEP_KINDS[step.kind]}</span>
                  {step.title}
                </summary>
                <pre>{step.detail}</pre>
              </details>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function PayoutMeter({
  payout,
  claimed,
}: Readonly<{ payout: number; claimed: number }>) {
  const share = percent(payout / claimed);
  return (
    <div className="meter-wrap">
      <div
        className="meter"
        role="img"
        aria-label={`Paying ${share} of the amount claimed`}
      >
        <span style={{ width: share }} />
      </div>
      <span className="note">
        {share} of {money(claimed)} claimed
      </span>
    </div>
  );
}

function stageClass(done: boolean, current: boolean): string {
  if (done) return "done";
  return current ? "current" : "";
}

export function Progress({ claim }: Readonly<{ claim: Claim }>) {
  const { decision } = claim;
  const stages: [string, boolean][] = [
    ["Submitted", true],
    ["Agent decided", decision !== null],
  ];
  if (claim.status === "waiting_for_signoff" || claim.sign_off)
    stages.push(["Signed off", claim.sign_off !== null]);
  stages.push(
    decision && decision.decision !== "approve"
      ? ["Closed", true]
      : ["Paid", claim.payment !== null],
  );
  const current = stages.findIndex(([, done]) => !done);
  return (
    <ol className="progress" aria-label="Progress">
      {stages.map(([name, done], index) => (
        <li
          key={name}
          className={stageClass(done, index === current)}
          aria-current={index === current ? "step" : undefined}
        >
          <span className="progress-dot">{done ? "✓" : index + 1}</span>
          {name}
        </li>
      ))}
    </ol>
  );
}

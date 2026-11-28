import { api } from "./api";
import { StatusChip, VerdictChip } from "./Chips";
import { STATUS_LABELS, STATUSES, label, money } from "./format";
import { useLoader } from "./hooks";

const always = () => true;

export function Queue() {
  const { data: claims, error } = useLoader(api.claims, always, 5000);

  if (error) return <p role="alert">Could not load the queue: {error}</p>;
  if (!claims) return <p>Loading the queue</p>;

  return (
    <>
      <h1>Claims queue</h1>
      <ul className="counts" aria-label="Claims by status">
        {STATUSES.map((status) => (
          <li key={status} className={`count status-${status}`}>
            <span className="number">
              {claims.filter((claim) => claim.status === status).length}
            </span>
            <span>{STATUS_LABELS[status]}</span>
          </li>
        ))}
      </ul>
      <section className="panel">
        <table>
          <thead>
            <tr>
              <th>Claim</th>
              <th>Customer</th>
              <th>Type</th>
              <th>Summary</th>
              <th className="amount">Claimed</th>
              <th>Submitted</th>
              <th>Status</th>
              <th>Decision</th>
            </tr>
          </thead>
          <tbody>
            {claims.map((claim) => (
              <tr key={claim.claim_id}>
                <td className="mono">
                  <a href={`#/claims/${claim.claim_id}`}>{claim.claim_id}</a>
                </td>
                <td>{claim.customer_name}</td>
                <td>{label(claim.claim_type)}</td>
                <td>{claim.summary}</td>
                <td className="amount mono">{money(claim.amount_claimed)}</td>
                <td className="mono">{claim.submitted_on}</td>
                <td>
                  <StatusChip status={claim.status} />
                </td>
                <td className="decision">
                  {claim.decision ? (
                    <>
                      <VerdictChip verdict={claim.decision} />
                      <span className="mono">{money(claim.payout ?? 0)}</span>
                    </>
                  ) : (
                    <span className="note">Not yet</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}

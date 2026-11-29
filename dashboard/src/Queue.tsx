import { useState } from "react";
import { api, type QueueEntry, type Status } from "./api";
import { StatusChip, VerdictChip } from "./Chips";
import { STATUS_LABELS, STATUSES, label, money, percent } from "./format";
import { useLoader } from "./hooks";

const always = () => true;
const APPROVAL_LIMIT = 1000;

type Filter = Status | "all";

function sum(claims: QueueEntry[], value: (claim: QueueEntry) => number) {
  return claims.reduce((total, claim) => total + value(claim), 0);
}

function Kpis({ claims }: Readonly<{ claims: QueueEntry[] }>) {
  const decided = claims.filter((claim) => claim.decision);
  const approved = decided.filter((claim) => claim.decision === "approve");
  const waiting = claims.filter((c) => c.status === "waiting_for_signoff");
  const tiles = [
    {
      name: "Claimed",
      value: money(sum(claims, (c) => c.amount_claimed)),
      note: `${String(claims.length)} claims in the queue`,
    },
    {
      name: "Paid out",
      value: money(sum(claims, (c) => c.paid ?? 0)),
      note: `${String(approved.filter((c) => c.paid).length)} claims paid`,
    },
    {
      name: "Awaiting sign-off",
      value: money(sum(waiting, (c) => c.payout ?? 0)),
      note: `${String(waiting.length)} over the ${money(APPROVAL_LIMIT)} limit`,
    },
    {
      name: "Approval rate",
      value: decided.length ? percent(approved.length / decided.length) : "-",
      note: `${String(decided.length)} decided by the agent`,
    },
  ];
  return (
    <ul className="kpis" aria-label="Key figures">
      {tiles.map((tile) => (
        <li key={tile.name} className="kpi">
          <span className="kpi-name">{tile.name}</span>
          <span className="kpi-value">{tile.value}</span>
          <span className="kpi-note">{tile.note}</span>
        </li>
      ))}
    </ul>
  );
}

function DecisionMix({ claims }: Readonly<{ claims: QueueEntry[] }>) {
  const parts = [
    { key: "approve", name: "Approved" },
    { key: "decline", name: "Declined" },
    { key: "refer", name: "Referred" },
    { key: null, name: "Undecided" },
  ].map((part) => ({
    ...part,
    count: claims.filter((claim) => claim.decision === part.key).length,
  }));
  return (
    <section className="panel mix" aria-label="Decision mix">
      <h2>Decision mix</h2>
      <div className="mix-bar">
        {parts
          .filter((part) => part.count)
          .map((part) => (
            <span
              key={part.name}
              className={`mix-${part.key ?? "none"}`}
              style={{ flexGrow: part.count }}
              title={`${part.name}: ${String(part.count)}`}
            />
          ))}
      </div>
      <ul className="legend">
        {parts.map((part) => (
          <li key={part.name}>
            <span className={`dot mix-${part.key ?? "none"}`} />
            {part.name} <span className="mono">{part.count}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function matches(claim: QueueEntry, search: string): boolean {
  const text = `${claim.claim_id} ${claim.customer_name} ${claim.incident_location}`;
  return text.toLowerCase().includes(search.trim().toLowerCase());
}

function ClaimRow({ claim }: Readonly<{ claim: QueueEntry }>) {
  return (
    <tr>
      <td className="mono">
        <a href={`#/claims/${claim.claim_id}`}>{claim.claim_id}</a>
      </td>
      <td>
        <strong>{claim.customer_name}</strong>
        <span className="sub">{claim.summary}</span>
      </td>
      <td>
        {label(claim.claim_type)}
        <span className="sub">{label(claim.plan)} plan</span>
      </td>
      <td>
        {claim.incident_location}
        <span className="sub mono">{claim.submitted_on}</span>
      </td>
      <td className="amount mono">{money(claim.amount_claimed)}</td>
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
      <td className="amount mono">
        {claim.paid === null ? (
          <span className="note">-</span>
        ) : (
          money(claim.paid)
        )}
      </td>
    </tr>
  );
}

export function Queue() {
  const { data: claims, error } = useLoader(api.claims, always, 5000);
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");

  if (error) return <p role="alert">Could not load the queue: {error}</p>;
  if (!claims) return <p>Loading the queue</p>;

  const shown = claims.filter(
    (claim) =>
      (filter === "all" || claim.status === filter) && matches(claim, search),
  );
  const filters: Filter[] = ["all", ...STATUSES];

  return (
    <>
      <section className="hero">
        <h1>Claims queue</h1>
        <p className="hero-line">Every claim, every decision, as it happens.</p>
      </section>
      <Kpis claims={claims} />
      <DecisionMix claims={claims} />
      <div className="toolbar">
        <div className="pills" role="group" aria-label="Filter by status">
          {filters.map((option) => (
            <button
              key={option}
              type="button"
              className={`pill status-${option}`}
              aria-pressed={filter === option}
              onClick={() => {
                setFilter(option);
              }}
            >
              {option === "all" ? "All" : STATUS_LABELS[option]}
              <span className="mono">
                {option === "all"
                  ? claims.length
                  : claims.filter((claim) => claim.status === option).length}
              </span>
            </button>
          ))}
        </div>
        <input
          type="search"
          className="search"
          placeholder="Search by claim, customer or place"
          aria-label="Search claims"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
          }}
        />
      </div>
      <section className="panel">
        <table>
          <thead>
            <tr>
              <th>Claim</th>
              <th>Customer</th>
              <th>Type and plan</th>
              <th>Where and when</th>
              <th className="amount">Claimed</th>
              <th>Status</th>
              <th>Decision</th>
              <th className="amount">Paid</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((claim) => (
              <ClaimRow key={claim.claim_id} claim={claim} />
            ))}
          </tbody>
        </table>
        {shown.length === 0 && <p className="note">No claims match.</p>}
      </section>
    </>
  );
}

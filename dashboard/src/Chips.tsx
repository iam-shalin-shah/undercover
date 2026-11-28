import type { Status, Verdict } from "./api";
import { STATUS_LABELS, VERDICT_LABELS } from "./format";

export function StatusChip({ status }: Readonly<{ status: Status }>) {
  return (
    <span className={`chip status-${status}`}>{STATUS_LABELS[status]}</span>
  );
}

export function VerdictChip({ verdict }: Readonly<{ verdict: Verdict }>) {
  return (
    <span className={`chip verdict-${verdict}`}>{VERDICT_LABELS[verdict]}</span>
  );
}

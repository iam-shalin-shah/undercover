import { useCallback, useState } from "react";
import { api } from "./api";
import { StatusChip } from "./Chips";
import { ClaimDetails, DecisionPanel, Progress, StepList } from "./ClaimParts";
import { useLoader } from "./hooks";
import { SignOffPanel } from "./SignOffPanel";

async function loadClaim(claimId: string) {
  const claim = await api.claim(claimId);
  const [steps, policy] = await Promise.all([
    api.steps(claimId),
    api.policy(claim.policy_id),
  ]);
  return { claim, steps, policy };
}

const inProgress = ({ claim }: Awaited<ReturnType<typeof loadClaim>>) =>
  claim.status === "in_progress";

export function ClaimPage({ claimId }: Readonly<{ claimId: string }>) {
  const load = useCallback(() => loadClaim(claimId), [claimId]);
  const { data, error, reload } = useLoader(load, inProgress);
  const [starting, setStarting] = useState(false);
  const [runError, setRunError] = useState<string>();

  if (error)
    return (
      <p role="alert">
        Could not load {claimId}: {error}
      </p>
    );
  if (!data) return <p>Loading {claimId}</p>;
  const { claim, steps, policy } = data;
  const canRun = claim.status === "waiting" || claim.status === "in_progress";

  function runAgent() {
    setStarting(true);
    setRunError(undefined);
    api
      .run(claimId)
      .then(reload, (reason: unknown) => {
        setRunError(reason instanceof Error ? reason.message : String(reason));
      })
      .finally(() => {
        setStarting(false);
      });
  }

  return (
    <>
      <p>
        <a href="#/">Back to the queue</a>
      </p>
      <div className="claim-head">
        <h1 className="mono">{claim.claim_id}</h1>
        <StatusChip status={claim.status} />
        <span>{claim.summary}</span>
        {canRun && (
          <div className="actions">
            <button type="button" onClick={runAgent} disabled={starting}>
              {claim.status === "in_progress" ? "Run agent again" : "Run agent"}
            </button>
          </div>
        )}
      </div>
      <Progress claim={claim} />
      {claim.status === "in_progress" && (
        <p className="note">The agent is working on this claim.</p>
      )}
      {runError && <p role="alert">{runError}</p>}
      <div className="columns">
        <ClaimDetails claim={claim} policy={policy} />
        <div>
          <DecisionPanel claim={claim} />
          {claim.status === "waiting_for_signoff" && claim.decision && (
            <SignOffPanel
              claimId={claim.claim_id}
              payout={claim.decision.payout}
              onSignedOff={reload}
            />
          )}
          <StepList steps={steps} />
        </div>
      </div>
    </>
  );
}

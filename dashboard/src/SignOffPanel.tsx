import { useState } from "react";
import { api } from "./api";
import { money } from "./format";
import { useLoader } from "./hooks";

export function SignOffPanel({
  claimId,
  payout,
  onSignedOff,
}: Readonly<{ claimId: string; payout: number; onSignedOff: () => void }>) {
  const { data: handlers } = useLoader(api.handlers);
  const [chosen, setChosen] = useState("");
  const [error, setError] = useState<string>();
  const handlerId = chosen || (handlers?.[0]?.handler_id ?? "");

  function signOff() {
    api.signOff(claimId, handlerId).then(onSignedOff, (reason: unknown) => {
      setError(reason instanceof Error ? reason.message : String(reason));
    });
  }

  return (
    <section className="panel" aria-label="Sign-off">
      <h2>Sign-off</h2>
      <p>
        The payout of {money(payout)} is over the approval limit. A handler must
        sign off before it is paid.
      </p>
      <div className="sign-off">
        <label>
          Handler{" "}
          <select
            value={handlerId}
            onChange={(event) => {
              setChosen(event.target.value);
            }}
          >
            {handlers?.map((handler) => (
              <option key={handler.handler_id} value={handler.handler_id}>
                {handler.name}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={signOff} disabled={!handlerId}>
          Sign off and pay
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

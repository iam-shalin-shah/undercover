import { api } from "./api";
import { useLoader } from "./hooks";

export function Instructions() {
  const { data: text, error } = useLoader(api.instructions);

  if (error)
    return <p role="alert">Could not load the instructions: {error}</p>;
  if (text === undefined) return <p>Loading the instructions</p>;

  return (
    <>
      <h1>Agent instructions</h1>
      <p className="note">
        What the UnderCover Agent works from on every claim. Read only.
      </p>
      <section className="panel">
        <pre className="instructions" aria-label="Agent instructions">
          {text}
        </pre>
      </section>
    </>
  );
}

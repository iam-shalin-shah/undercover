import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Instructions } from "./Instructions";
import { failure, stubApi } from "./testing";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("shows the agent's instructions, read only", async () => {
  stubApi({
    "GET /api/agent/instructions": { text: "You are the UnderCover Agent." },
  });
  render(<Instructions />);
  const text = await screen.findByLabelText("Agent instructions");
  expect(text.textContent).toBe("You are the UnderCover Agent.");
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.queryByRole("button")).toBeNull();
});

it("says when the instructions can't be loaded", async () => {
  stubApi({ "GET /api/agent/instructions": failure(500, "Missing") });
  render(<Instructions />);
  expect((await screen.findByRole("alert")).textContent).toBe(
    "Could not load the instructions: Missing",
  );
});

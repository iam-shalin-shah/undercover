import { expect, it } from "vitest";
import { label, money, timestamp } from "./format";

it("formats money in US dollars", () => {
  expect(money(1250)).toBe("$1,250.00");
  expect(money(0)).toBe("$0.00");
});

it("turns codes into labels", () => {
  expect(label("trip_delay")).toBe("Trip delay");
  expect(label("baggage")).toBe("Baggage");
});

it("formats timestamps", () => {
  expect(timestamp("2026-11-28T17:17:51+00:00")).toBe(
    "2026-11-28 17:17:51 UTC",
  );
});

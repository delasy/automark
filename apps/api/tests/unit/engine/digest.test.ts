import { describe, expect, it } from "vitest";
import { digestWindow } from "../../../src/engine/digest.js";

describe("digestWindow", () => {
  it.each([
    { now: "2026-06-20T06:59:59.999Z", day: "2026-06-19", since: "2026-06-18T07:00:00.000Z" },
    { now: "2026-06-20T07:00:00.000Z", day: "2026-06-20", since: "2026-06-19T07:00:00.000Z" },
    { now: "2026-06-21T00:01:00.000Z", day: "2026-06-20", since: "2026-06-19T07:00:00.000Z" },
  ])("at $now is the 24 hours before 07:00 UTC on $day", ({ day, now, since }) => {
    expect(digestWindow(new Date(now))).toMatchObject({
      createdBefore: new Date(`${day}T07:00:00.000Z`),
      createdSince: new Date(since),
      day,
    });
  });
});

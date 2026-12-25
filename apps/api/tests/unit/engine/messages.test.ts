import { describe, expect, it } from "vitest";
import { EngineMessageSchema, MAX_SIGNALS_PER_GRADE } from "../../../src/engine/messages.js";

function gradeOf(signalCount: number): unknown {
  return {
    type: "signals.grade",
    productId: "product-1",
    signalIds: Array.from({ length: signalCount }, (_, index) => `signal-${String(index)}`),
  };
}

describe("EngineMessageSchema", () => {
  it("takes 1 to 20 signals in one grade job", () => {
    expect(MAX_SIGNALS_PER_GRADE).toBe(20);
    expect(
      [0, 1, 20, 21].map((count) => EngineMessageSchema.safeParse(gradeOf(count)).success),
    ).toEqual([false, true, true, false]);
  });

  it("still reads a message that was queued before the last deploy", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const change = {
      type: "targeting.apply",
      productId: id,
      changedAt: "2026-12-24T00:00:00.000Z",
      addedCompetitors: ["rival.example"],
      addedKeywords: [],
      haveTargetsChanged: true,
      removedCompetitors: [],
      removedKeywords: ["late invoices"],
    };

    expect(EngineMessageSchema.parse(change)).toEqual(change);
    expect(EngineMessageSchema.parse({ type: "digest.send", teamId: id })).toEqual({
      type: "digest.send",
      organizationId: id,
    });
  });

  it("refuses an empty id", () => {
    expect(EngineMessageSchema.safeParse({ type: "query.poll", queryId: "" }).success).toBe(false);
  });
});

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

  it("refuses an empty id", () => {
    expect(EngineMessageSchema.safeParse({ type: "query.poll", queryId: "" }).success).toBe(false);
  });
});

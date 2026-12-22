import { describe, expect, it } from "vitest";
import { teamPlanActivationPendingKey } from "../../src/lib/storage-keys";

describe("teamPlanActivationPendingKey", () => {
  it("gives each team its own key", () => {
    expect(teamPlanActivationPendingKey("t_1")).toBe(teamPlanActivationPendingKey("t_1"));
    expect(teamPlanActivationPendingKey("t_1")).not.toBe(teamPlanActivationPendingKey("t_2"));
  });
});

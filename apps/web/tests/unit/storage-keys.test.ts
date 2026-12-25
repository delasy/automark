import { describe, expect, it } from "vitest";
import { organizationPlanActivationPendingKey } from "../../src/lib/storage-keys";

describe("organizationPlanActivationPendingKey", () => {
  it("gives each organization its own key", () => {
    expect(organizationPlanActivationPendingKey("t_1")).toBe(
      organizationPlanActivationPendingKey("t_1"),
    );
    expect(organizationPlanActivationPendingKey("t_1")).not.toBe(
      organizationPlanActivationPendingKey("t_2"),
    );
  });
});

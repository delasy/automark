import { SignalSource } from "@huglead/db";
import { describe, expect, it } from "vitest";
import { engineConstants } from "../../../src/engine/constants.js";

describe("engineConstants", () => {
  it.each(Object.values(SignalSource))(
    "polls %s on a cadence step by default and at its fastest, so it can move one step at a time",
    (source) => {
      const steps: readonly number[] = engineConstants.intervalStepsMinutes;
      const defaultStep = steps.indexOf(engineConstants.defaultIntervalMinutes[source]);
      const fastestStep = steps.indexOf(engineConstants.fastestIntervalMinutes[source]);

      expect(defaultStep).toBeGreaterThanOrEqual(0);
      expect(fastestStep).toBeGreaterThanOrEqual(defaultStep);
    },
  );
});

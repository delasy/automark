import { describe, expect, it } from "vitest";
import { setupRetryAnswer } from "../../src/lib/setup-retry";

describe("setupRetryAnswer", () => {
  it("says what a try did, and nothing before one or once setup is finished", () => {
    expect(setupRetryAnswer(undefined)).toBeNull();
    expect(setupRetryAnswer({ status: "finished" })).toBeNull();
    expect(setupRetryAnswer({ status: "started" })).toMatch(/started setup again/u);
    expect(setupRetryAnswer({ status: "running" })).toMatch(/already running/u);
    expect(setupRetryAnswer({ status: "limit_reached" })).toMatch(/today's tries/u);
  });
});

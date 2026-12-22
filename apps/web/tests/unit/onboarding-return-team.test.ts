import { afterEach, describe, expect, it, vi } from "vitest";
import {
  readOnboardingReturnTeam,
  stashOnboardingReturnTeam,
} from "../../src/lib/onboarding-return-team";

function memorySessionStorage(): Pick<Storage, "getItem" | "setItem"> {
  const values = new Map<string, string>();

  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

describe("onboarding return team", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reads back the team stashed in session storage", () => {
    vi.stubGlobal("window", { sessionStorage: memorySessionStorage() });

    stashOnboardingReturnTeam("team_1");

    expect(readOnboardingReturnTeam()).toBe("team_1");
  });

  it("reads undefined when no team was stashed", () => {
    vi.stubGlobal("window", { sessionStorage: memorySessionStorage() });

    expect(readOnboardingReturnTeam()).toBeUndefined();
  });
});

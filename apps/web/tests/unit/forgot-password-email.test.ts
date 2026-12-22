import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  popForgotPasswordEmail,
  stashForgotPasswordEmail,
} from "../../src/lib/forgot-password-email";

function memorySessionStorage(): Storage {
  const items = new Map<string, string>();

  return {
    get length() {
      return items.size;
    },
    clear: () => {
      items.clear();
    },
    getItem: (key) => items.get(key) ?? null,
    key: (index) => Array.from(items.keys())[index] ?? null,
    removeItem: (key) => {
      items.delete(key);
    },
    setItem: (key, value) => {
      items.set(key, value);
    },
  };
}

describe("forgot password email hand-off", () => {
  beforeEach(() => {
    vi.stubGlobal("window", { sessionStorage: memorySessionStorage() });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns the stashed email once, then an empty string", () => {
    stashForgotPasswordEmail("ada@example.com");

    expect(popForgotPasswordEmail()).toBe("ada@example.com");
    expect(popForgotPasswordEmail()).toBe("");
  });

  it("keeps the earlier email when an empty one is stashed", () => {
    stashForgotPasswordEmail("ada@example.com");
    stashForgotPasswordEmail("");

    expect(popForgotPasswordEmail()).toBe("ada@example.com");
  });

  it("returns an empty string when nothing was stashed", () => {
    expect(popForgotPasswordEmail()).toBe("");
  });
});

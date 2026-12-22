import { afterEach, describe, expect, it, vi } from "vitest";
import { reportError } from "../../src/lib/error-reporting";
import {
  safeGetItem,
  safeRemoveItem,
  safeSessionGetItem,
  safeSessionRemoveItem,
  safeSessionSetItem,
  safeSetItem,
} from "../../src/lib/storage";

vi.mock("../../src/lib/error-reporting");

const KEY = "automark_test_key";

class MemoryStorage {
  private readonly values = new Map<string, string>();

  public getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  public setItem(key: string, value: string): void {
    this.values.set(key, value);
  }

  public removeItem(key: string): void {
    this.values.delete(key);
  }
}

class BlockedStorage {
  public getItem(): string | null {
    throw new Error("blocked");
  }

  public setItem(): void {
    throw new Error("blocked");
  }

  public removeItem(): void {
    throw new Error("blocked");
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(reportError).mockClear();
});

describe("local storage helpers", () => {
  it("do nothing and read null on the server", () => {
    safeSetItem(KEY, "1");
    safeRemoveItem(KEY);

    expect(safeGetItem(KEY)).toBeNull();
    expect(reportError).not.toHaveBeenCalled();
  });

  it("write, read and remove a value in the browser", () => {
    vi.stubGlobal("window", { localStorage: new MemoryStorage() });

    safeSetItem(KEY, "1");
    expect(safeGetItem(KEY)).toBe("1");

    safeRemoveItem(KEY);
    expect(safeGetItem(KEY)).toBeNull();
  });

  it("read null and report when storage is blocked", () => {
    vi.stubGlobal("window", { localStorage: new BlockedStorage() });

    safeSetItem(KEY, "1");
    safeRemoveItem(KEY);

    expect(safeGetItem(KEY)).toBeNull();
    expect(reportError).toHaveBeenCalledTimes(3);
  });
});

describe("session storage helpers", () => {
  it("do nothing and read null on the server", () => {
    safeSessionSetItem(KEY, "1");
    safeSessionRemoveItem(KEY);

    expect(safeSessionGetItem(KEY)).toBeNull();
    expect(reportError).not.toHaveBeenCalled();
  });

  it("write, read and remove a value in the browser", () => {
    vi.stubGlobal("window", { sessionStorage: new MemoryStorage() });

    safeSessionSetItem(KEY, "1");
    expect(safeSessionGetItem(KEY)).toBe("1");

    safeSessionRemoveItem(KEY);
    expect(safeSessionGetItem(KEY)).toBeNull();
  });

  it("read null and report when storage is blocked", () => {
    vi.stubGlobal("window", { sessionStorage: new BlockedStorage() });

    safeSessionSetItem(KEY, "1");
    safeSessionRemoveItem(KEY);

    expect(safeSessionGetItem(KEY)).toBeNull();
    expect(reportError).toHaveBeenCalledTimes(3);
  });
});

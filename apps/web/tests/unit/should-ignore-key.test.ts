import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { shouldIgnoreKey } from "../../src/lib/should-ignore-key";

class FakeElement extends EventTarget {
  public readonly isContentEditable: boolean;
  public readonly tagName: string;

  public constructor(tagName: string, isContentEditable = false) {
    super();
    this.tagName = tagName;
    this.isContentEditable = isContentEditable;
  }
}

beforeEach(() => {
  vi.stubGlobal("HTMLElement", FakeElement);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("shouldIgnoreKey", () => {
  it("ignores shortcuts typed into form fields and editable content", () => {
    expect(shouldIgnoreKey(new FakeElement("INPUT"))).toBe(true);
    expect(shouldIgnoreKey(new FakeElement("TEXTAREA"))).toBe(true);
    expect(shouldIgnoreKey(new FakeElement("SELECT"))).toBe(true);
    expect(shouldIgnoreKey(new FakeElement("DIV", true))).toBe(true);
  });

  it("handles shortcuts on other elements, non-elements and no target", () => {
    expect(shouldIgnoreKey(new FakeElement("DIV"))).toBe(false);
    expect(shouldIgnoreKey(new EventTarget())).toBe(false);
    expect(shouldIgnoreKey(null)).toBe(false);
  });
});

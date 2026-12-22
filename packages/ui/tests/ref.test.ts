import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { assignRef } from "../src/ref.js";

describe("assignRef", () => {
  it("calls a callback ref with the value", () => {
    const ref = vi.fn<(value: string | null) => void>();

    assignRef(ref, "node");

    expect(ref).toHaveBeenCalledWith("node");
  });

  it("sets the current value of an object ref", () => {
    const ref = createRef<string>();

    assignRef(ref, "node");

    expect(ref.current).toBe("node");
  });

  it("ignores a missing ref", () => {
    expect(() => {
      assignRef<string>(undefined, "node");
      assignRef<string>(null, "node");
    }).not.toThrow();
  });
});

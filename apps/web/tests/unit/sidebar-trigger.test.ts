// @vitest-environment happy-dom
import { act, createElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, describe, expect, it } from "vitest";
import { useSidebarTrigger } from "../../src/components/shell/useSidebarTrigger";

interface ShellProbeProps {
  page: "billing" | "members";
}

function ShellProbe({ page }: Readonly<ShellProbeProps>): ReactNode {
  const { attachTrigger } = useSidebarTrigger();

  return createElement(
    "main",
    null,
    createElement("a", { href: "#content", id: "link" }, "A link outside the page"),
    createElement("button", { id: `${page}-trigger`, key: page, ref: attachTrigger }, "Toggle"),
  );
}

function focusedAfterPageChange(focusedBefore: string): string | undefined {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);

  act(() => root.render(createElement(ShellProbe, { page: "members" })));
  document.getElementById(focusedBefore)?.focus();
  act(() => root.render(createElement(ShellProbe, { page: "billing" })));
  const focused = document.activeElement?.id;

  act(() => root.unmount());
  container.remove();

  return focused;
}

beforeAll(() => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
});

describe("useSidebarTrigger", () => {
  it("passes focus from the toggle of the page being left to the next page's toggle", () => {
    expect(focusedAfterPageChange("members-trigger")).toBe("billing-trigger");
  });

  it("leaves focus alone when the toggle did not have it", () => {
    expect(focusedAfterPageChange("link")).toBe("link");
  });
});

import { usePresence as useMotionPresence } from "motion/react";
import { act, createElement, useSyncExternalStore, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Presence } from "../src/components/Presence.js";

interface HeldExitProps {
  children: ReactNode;
}

interface ReplyCount {
  read: () => number;
  set: (count: number) => void;
  subscribe: (listener: () => void) => () => void;
}

interface RunningRepliesProps {
  replies: ReplyCount;
}

const roots: Root[] = [];

function replyCount(initial: number): ReplyCount {
  const listeners = new Set<() => void>();
  let count = initial;

  return {
    read: () => count,
    set: (next) => {
      count = next;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

function HeldExit({ children }: Readonly<HeldExitProps>) {
  useMotionPresence();

  return createElement("section", null, children);
}

function RunningReplies({ replies }: Readonly<RunningRepliesProps>) {
  const count = useSyncExternalStore(replies.subscribe, replies.read);

  return createElement(
    Presence,
    null,
    createElement(HeldExit, null, createElement("p", null, `Inviting ${count} members`)),
  );
}

function mount(): { container: HTMLElement; render: (node: ReactNode) => void } {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  roots.push(root);

  return { container, render: (node) => act(() => root.render(node)) };
}

beforeAll(() => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
});

afterEach(() => {
  roots.splice(0).forEach((root) => act(() => root.unmount()));
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("Presence", () => {
  it("keeps one copy of a nested Presence's child, with no React key error, when it re-renders while its parent exits", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const replies = replyCount(3);
    const { container, render } = mount();
    const dialog = (open: boolean): ReactNode =>
      createElement(
        Presence,
        null,
        open ? createElement(HeldExit, null, createElement(RunningReplies, { replies })) : null,
      );

    render(dialog(true));
    render(dialog(false));
    act(() => replies.set(2));

    expect(consoleError).not.toHaveBeenCalled();
    expect(container.querySelectorAll("p")).toHaveLength(1);
  });
});

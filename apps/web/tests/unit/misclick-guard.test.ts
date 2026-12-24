// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createMisclickGuard,
  MISCLICK_GUARD_MS,
  type MisclickGuard,
} from "../../src/lib/misclick-guard";

type Signal = [string, () => void];

interface Press {
  end: () => void;
  start: () => void;
}

let guard: MisclickGuard;
let stop: () => void;

function send(event: Event): void {
  document.body.dispatchEvent(event);
}

function pressKey(code: string, repeat = false): void {
  send(new KeyboardEvent("keydown", { bubbles: true, code, repeat }));
}

function pointerPress(pointerType: string, pointerId: number): Press {
  return {
    end: () => send(new PointerEvent("pointerup", { bubbles: true, pointerId, pointerType })),
    start: () => send(new PointerEvent("pointerdown", { bubbles: true, pointerId, pointerType })),
  };
}

const presses: ReadonlyArray<[string, Press]> = [
  ["mouse", pointerPress("mouse", 1)],
  ["touch", pointerPress("touch", 7)],
  ["pen", pointerPress("pen", 8)],
  [
    // A button pressed while another is held sends mouse events but no pointer events.
    "second mouse button",
    {
      end: () => send(new MouseEvent("mouseup", { bubbles: true, button: 0 })),
      start: () => send(new MouseEvent("mousedown", { bubbles: true, button: 0 })),
    },
  ],
  [
    "Space",
    {
      end: () => send(new KeyboardEvent("keyup", { bubbles: true, code: "Space" })),
      start: () => pressKey("Space"),
    },
  ],
];

function showPage(persisted: boolean): void {
  window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted }));
}

function expectFullGuard(): void {
  expect(guard.isGuarding()).toBe(true);
  vi.advanceTimersByTime(MISCLICK_GUARD_MS - 1);
  expect(guard.isGuarding()).toBe(true);
  vi.advanceTimersByTime(1);
  expect(guard.isGuarding()).toBe(false);
}

beforeEach(() => {
  vi.useFakeTimers();
  guard = createMisclickGuard();
  stop = guard.subscribe(vi.fn());
});

afterEach(() => {
  stop();
  vi.useRealTimers();
});

describe("createMisclickGuard", () => {
  it("guards from the first render and ends by itself when the browser sends no event", () => {
    expectFullGuard();
  });

  it.each<Signal>([
    [
      "is shown again without gaining focus",
      () => document.dispatchEvent(new Event("visibilitychange")),
    ],
    ["gains focus without having been hidden", () => window.dispatchEvent(new Event("focus"))],
    ["comes back from the back-forward cache", () => showPage(true)],
    ["is under a key held since before it was shown", () => pressKey("Enter", true)],
  ])("guards again when the page %s", (_when, signal) => {
    vi.advanceTimersByTime(MISCLICK_GUARD_MS);

    signal();

    expectFullGuard();
  });

  it.each(presses)("starts over with a %s press made during it", (_name, { start }) => {
    vi.advanceTimersByTime(MISCLICK_GUARD_MS - 1);

    start();

    expectFullGuard();
  });

  it.each(presses)(
    "guards the release of a %s press begun during it, however long it was held",
    (_name, { end, start }) => {
      start();
      vi.advanceTimersByTime(MISCLICK_GUARD_MS * 3);

      end();

      expectFullGuard();
    },
  );

  it.each(presses)(
    "guards the release of a %s press that was under way when the page was shown again",
    (_name, { end, start }) => {
      vi.advanceTimersByTime(MISCLICK_GUARD_MS);
      start();
      document.dispatchEvent(new Event("visibilitychange"));
      vi.advanceTimersByTime(MISCLICK_GUARD_MS);

      end();

      expectFullGuard();
    },
  );

  it.each(presses)(
    "lets a %s press through, however long, once it has ended",
    (_name, { end, start }) => {
      vi.advanceTimersByTime(MISCLICK_GUARD_MS);

      start();
      vi.advanceTimersByTime(MISCLICK_GUARD_MS * 3);
      end();

      expect(guard.isGuarding()).toBe(false);
    },
  );

  it.each(presses)(
    "lets the next %s press through when a release never came",
    (_name, { end, start }) => {
      start();
      vi.advanceTimersByTime(MISCLICK_GUARD_MS);

      start();
      end();

      expect(guard.isGuarding()).toBe(false);
    },
  );

  it("sees a press on an element that keeps its events to itself", () => {
    const toast = document.body.appendChild(document.createElement("div"));
    toast.addEventListener("pointerdown", (event) => event.stopPropagation());
    vi.advanceTimersByTime(MISCLICK_GUARD_MS - 1);

    toast.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 1 }));

    toast.remove();
    expectFullGuard();
  });

  it("lets a key repeat that was first pressed after it ended, and a page that finishes loading late", () => {
    vi.advanceTimersByTime(MISCLICK_GUARD_MS);

    pressKey("Enter");
    pressKey("Enter", true);
    showPage(false);

    expect(guard.isGuarding()).toBe(false);
  });

  it("tells its listener when it ends and when it starts again", () => {
    const seen: boolean[] = [];
    stop();
    stop = guard.subscribe(() => seen.push(guard.isGuarding()));
    seen.length = 0;

    vi.advanceTimersByTime(MISCLICK_GUARD_MS);
    window.dispatchEvent(new Event("focus"));

    expect(seen).toEqual([false, true]);
  });

  it("stops listening and leaves no timer behind", () => {
    vi.advanceTimersByTime(MISCLICK_GUARD_MS);
    stop();

    window.dispatchEvent(new Event("focus"));

    expect(guard.isGuarding()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });
});

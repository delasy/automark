// @vitest-environment happy-dom
import { httpStatus, time } from "@huglead/shared/constants";
import { act, createElement } from "react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DisplayNameForm } from "../../src/components/account/DisplayNameForm";
import { UnsavedChangesGuard } from "../../src/components/UnsavedChangesGuard";
import { updateUser } from "../../src/lib/auth-client";
import { buttonNamed, click, mount, typeInto, unmountAll } from "../support/dom";

const push = vi.fn<(href: string) => void>();

vi.mock(import("../../src/lib/auth-client"), () => ({ updateUser: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

type UpdateUserResult = Awaited<ReturnType<typeof updateUser>>;

const REFUSAL = {
  message: "Wait a moment, then try again.",
  status: httpStatus.TOO_MANY_REQUESTS,
  statusText: "Too Many Requests",
};

let followed: boolean[];

function answerOnce(error: UpdateUserResult["error"]): void {
  vi.mocked(updateUser).mockResolvedValueOnce({ data: null, error } as UpdateUserResult);
}

function sentNames(): unknown[] {
  return vi.mocked(updateUser).mock.calls.map(([body]) => body);
}

function openForm(): HTMLInputElement {
  mount(createElement(DisplayNameForm, { initialName: "Ann" }));
  mount(createElement(UnsavedChangesGuard));
  const input = document.querySelector("input");

  if (input === null) {
    throw new Error("No field");
  }

  return input;
}

function followLink(): void {
  const link = document.createElement("a");
  link.href = "/acme/leads";
  document.body.append(link);
  link.addEventListener("click", (event) => {
    followed.push(!event.defaultPrevented);
    event.preventDefault();
  });
  act(() => link.click());
}

function wait(ms: number): Promise<void> {
  return act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function pageText(): string {
  return document.body.textContent;
}

beforeEach(() => {
  vi.useFakeTimers();
  followed = [];
});

afterEach(() => {
  unmountAll();
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe("DisplayNameForm", () => {
  it("keeps a refused name with the reason, and saves it with Try again", async () => {
    answerOnce(REFUSAL);
    const input = openForm();
    typeInto(input, "Ann Lee");
    await wait(time.ONE_SECOND);
    expect(input.value).toBe("Ann Lee");
    expect(pageText()).toContain(REFUSAL.message);

    act(() => buttonNamed("Try again").focus());
    await wait(0);
    expect(sentNames(), "reaching the button is not leaving the field").toHaveLength(1);

    answerOnce(null);
    click(buttonNamed("Try again"));
    expect(document.activeElement).toBe(input);
    await wait(0);

    expect(sentNames()).toEqual([{ name: "Ann Lee" }, { name: "Ann Lee" }]);
    expect(pageText()).toContain("Saved");
    expect(pageText()).not.toContain("Try again");
  });

  it("never sends an invalid name, and asks before a link leaves it behind", async () => {
    const input = openForm();
    typeInto(input, "");
    await wait(time.ONE_SECOND);
    expect(pageText()).toContain("Name is required");

    followLink();

    expect(followed).toEqual([false]);
    expect(pageText()).toContain("Leave without saving?");
    expect(sentNames()).toEqual([]);
  });

  it("follows a link right after a change without asking, and says so if the save then fails", async () => {
    answerOnce(REFUSAL);
    typeInto(openForm(), "Ann Lee");

    followLink();
    act(unmountAll);
    await wait(0);

    expect(followed).toEqual([true]);
    expect(sentNames()).toEqual([{ name: "Ann Lee" }]);
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(
      "Your last change on Account settings wasn't saved.",
      expect.anything(),
    );
  });

  it("lets the browser ask before the tab closes on a change that is not saved yet", async () => {
    answerOnce(null);
    typeInto(openForm(), "Ann Lee");
    const closeTab = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };

    expect(closeTab()).toBe(true);
    await wait(time.ONE_SECOND);
    expect(closeTab()).toBe(false);
  });
});

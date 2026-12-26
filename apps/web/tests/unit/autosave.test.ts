// @vitest-environment happy-dom
import { httpStatus, time } from "@huglead/shared/constants";
import fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../src/lib/api-response";
import {
  autosaveWait,
  FieldSaver,
  fieldView,
  type AutosaveCheck,
  type FieldSaverInput,
} from "../../src/lib/autosave";
import {
  finishSaves,
  hasUnfinishedSaves,
  unsavedChangesStore,
} from "../../src/lib/unsaved-changes";

const FAILURE = "Couldn't save it.";
const REASON = "Write something.";
const REFUSED = new ApiError("Refused", httpStatus.CONFLICT);
const LOST = new TypeError("Failed to fetch");
const LONG = time.ONE_HOUR;

interface Request {
  fail: (err: Error) => Promise<void>;
  succeed: (stored?: string) => Promise<void>;
  value: string;
}

type OpenOptions = Partial<Pick<FieldSaverInput<string>, "savedValue" | "scope" | "waitMs">>;

let requests: Request[];
let leaves: (() => void)[];
let scopes = 0;

function check(draft: string): AutosaveCheck<string> {
  const value = draft.trim();
  return value === "" ? { error: REASON, ok: false } : { ok: true, value };
}

function save(value: string): Promise<string> {
  return new Promise((resolve, reject) => {
    requests.push({
      fail: async (err) => {
        reject(err);
        await vi.advanceTimersByTimeAsync(0);
      },
      succeed: async (stored = value) => {
        resolve(stored);
        await vi.advanceTimersByTimeAsync(0);
      },
      value,
    });
  });
}

function openField({
  savedValue = "a",
  scope = `field-${(scopes += 1)}`,
  waitMs = autosaveWait.choice,
}: OpenOptions = {}) {
  const onFailedAfterLeaving = vi.fn<() => void>();
  const input: FieldSaverInput<string> = {
    failureText: () => FAILURE,
    onFailedAfterLeaving,
    save,
    savedValue,
    scope,
    validate: check,
    waitMs,
  };
  const field = new FieldSaver(input);
  const leavePage = field.open();
  leaves.push(leavePage);

  return {
    change: (value: string, ownWaitMs?: number | null) => field.change(value, ownWaitMs),
    enter: () => field.flush(),
    leave: () => field.leave(),
    leavePage,
    onFailedAfterLeaving,
    store: (stored: string) => field.update({ ...input, savedValue: stored }),
    value: () => field.store.getState().draft,
    view: () => fieldView(field.store.getState(), check),
  };
}

function wait(ms: number): Promise<unknown> {
  return vi.advanceTimersByTimeAsync(ms);
}

function sent(): string[] {
  return requests.map(({ value }) => value);
}

function request(index: number): Request {
  const found = requests[index];

  if (found === undefined) {
    throw new Error(`No request ${index}`);
  }

  return found;
}

async function turnTab(visibility: DocumentVisibilityState): Promise<void> {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(visibility);
  document.dispatchEvent(new Event("visibilitychange"));
  await wait(0);
}

function isUnfinished(): boolean {
  return hasUnfinishedSaves(unsavedChangesStore.getState());
}

beforeEach(() => {
  vi.useFakeTimers();
  requests = [];
  leaves = [];
});

afterEach(async () => {
  leaves.forEach((leave) => leave());
  await wait(0);

  for (let answered = 0; answered < requests.length; answered += 1) {
    await request(answered).succeed();
  }

  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("when a field saves", () => {
  it("sends a choice once, 1 s after the last change", async () => {
    const field = openField();

    field.change("b");
    await wait(900);
    field.change("c");
    await wait(999);
    expect(sent()).toEqual([]);
    expect(field.view().status).toBe("saving");

    await wait(1);
    expect(sent()).toEqual(["c"]);
  });

  it("sends typed text 5 s after the last key", async () => {
    const field = openField({ waitMs: autosaveWait.text });

    field.change("b");
    await wait(4 * time.ONE_SECOND);
    field.change("bc");
    await wait(4.9 * time.ONE_SECOND);
    expect(sent()).toEqual([]);

    await wait(time.HALF_SECOND);
    expect(sent()).toEqual(["bc"]);
  });

  it.each([
    ["on leaving the field", (field: ReturnType<typeof openField>) => field.leave()],
    ["on Enter", (field: ReturnType<typeof openField>) => field.enter()],
    ["when the tab gets hidden", () => turnTab("hidden")],
    ["when the page is left", (field: ReturnType<typeof openField>) => field.leavePage()],
  ])("sends typed text at once and only once %s, in every mode", async (_, act) => {
    for (const waitMs of Object.values(autosaveWait)) {
      const earlier = requests.length;
      const field = openField({ waitMs });
      field.change("b");

      void act(field);
      await wait(0);
      expect(sent().slice(earlier)).toEqual(["b"]);

      await request(earlier).succeed();
      await wait(LONG);
      expect(sent().slice(earlier)).toEqual(["b"]);
    }
  });

  it("never sends while the user types when the field asks for that", async () => {
    const field = openField({ waitMs: autosaveWait.leaving });

    field.change("b");
    await wait(LONG);
    await turnTab("visible");

    expect(sent()).toEqual([]);
    expect(field.view().status, "nothing is on its way yet").toBe("idle");
    expect(isUnfinished(), "closing the tab would lose it").toBe(true);
  });

  it("lets one change wait differently from the field", async () => {
    const field = openField({ waitMs: autosaveWait.leaving });

    field.change("b", autosaveWait.choice);
    await wait(autosaveWait.choice);

    expect(sent()).toEqual(["b"]);
  });

  it("keeps the tab open until everything is answered", async () => {
    const field = openField();
    expect(isUnfinished()).toBe(false);

    field.change("b");
    expect(isUnfinished()).toBe(true);
    await wait(autosaveWait.choice);
    expect(isUnfinished()).toBe(true);
    await request(0).succeed();
    expect(isUnfinished()).toBe(false);
  });

  it("says Saved for 3 s after the answer", async () => {
    const field = openField();
    field.change("b");
    void field.enter();
    await wait(0);
    expect(field.view().status).toBe("saving");

    await request(0).succeed();
    await wait(2.9 * time.ONE_SECOND);
    expect(field.view().status).toBe("saved");
    await wait(time.HALF_SECOND);
    expect(field.view().status).toBe("idle");
  });
});

describe("what a field never sends", () => {
  it("a value set back to the stored one before the wait ends", async () => {
    const field = openField();

    field.change("b");
    field.change("a");
    expect(field.view().status).toBe("idle");
    expect(isUnfinished()).toBe(false);
    await wait(LONG);
    field.leave();
    await wait(0);

    expect(sent()).toEqual([]);
  });

  it("an invalid value, whose reason shows after the wait or on leaving", async () => {
    const field = openField();

    field.change(" ");
    expect(field.view()).toMatchObject({ error: null, isUnsaved: true, status: "idle" });
    await wait(autosaveWait.choice);
    expect(field.view().error).toBe(REASON);

    field.change("  ");
    expect(field.view().error, "not on each key").toBeNull();
    field.leave();
    expect(field.view().error).toBe(REASON);

    await turnTab("hidden");
    field.leavePage();
    await wait(LONG);
    expect(sent()).toEqual([]);
    expect(field.value()).toBe("  ");
  });

  it("calls a stored value that is invalid by itself neither wrong nor unsaved", async () => {
    const field = openField({ savedValue: "" });

    field.leave();
    await wait(LONG);

    expect(field.view()).toEqual({
      error: null,
      isFailed: false,
      isUnsaved: false,
      status: "idle",
    });
  });
});

describe("a change made while a save is on its way", () => {
  it("goes out after it as one request with the latest value, which no answer replaces", async () => {
    const field = openField();
    field.change("b");
    await wait(autosaveWait.choice);

    field.change("c");
    await wait(autosaveWait.choice);
    field.change("d");
    await wait(autosaveWait.choice);
    expect(sent(), "one at a time").toEqual(["b"]);

    await request(0).succeed();
    expect(field.value()).toBe("d");
    expect(field.view().status, "not Saved before the last answer").toBe("saving");
    expect(sent()).toEqual(["b", "d"]);

    await request(1).succeed();
    expect(field.value()).toBe("d");
    expect(field.view().status).toBe("saved");
    await wait(LONG);
    expect(sent()).toEqual(["b", "d"]);
  });

  it("restores the stored value when it was undone meanwhile", async () => {
    const field = openField();
    field.change("b");
    await wait(autosaveWait.choice);
    field.change("a");
    await wait(autosaveWait.choice);

    await request(0).succeed();

    expect(sent()).toEqual(["b", "a"]);
    expect(field.value()).toBe("a");
  });

  it("waits until the user leaves the field again, when the field asks for that", async () => {
    const scope = "one-product";
    const other = openField({ scope });
    const field = openField({ scope, waitMs: autosaveWait.leaving });
    other.change("x");
    void other.enter();
    await wait(0);
    field.change("b");
    field.leave();

    field.change("half an addr");
    await request(0).succeed();
    await wait(LONG);
    expect(sent(), "half a text must not go out in the place of b").toEqual(["x"]);

    field.change("half an address, finished");
    field.leave();
    await wait(0);
    expect(sent()).toEqual(["x", "half an address, finished"]);
  });
});

describe("fields that share a scope", () => {
  it("go out one at a time, each with its latest value", async () => {
    const scope = "two-fields";
    const first = openField({ scope });
    const second = openField({ scope });

    first.change("b");
    second.change("m");
    await wait(autosaveWait.choice);
    expect(sent()).toEqual(["b"]);
    expect(second.view().status).toBe("saving");

    second.change("n");
    await wait(autosaveWait.choice);
    await request(0).fail(REFUSED);
    expect(sent()).toEqual(["b", "n"]);

    await request(1).succeed();
    expect([first.value(), second.value()]).toEqual(["b", "n"]);
    expect([first.view().error, second.view().error]).toEqual([FAILURE, null]);
  });

  it("send nothing for an edit undone while it waited for its turn", async () => {
    const scope = "undone-in-line";
    const first = openField({ scope });
    const second = openField({ scope });
    first.change("b");
    second.change("m");
    await wait(autosaveWait.choice);

    second.change("a");
    await wait(autosaveWait.choice);
    await request(0).succeed();
    await wait(LONG);

    expect(sent()).toEqual(["b"]);
    expect(second.view().status).toBe("idle");
  });
});

describe("a failed save", () => {
  async function failOnce(err: Error = REFUSED, options?: OpenOptions) {
    const field = openField(options);
    field.change("b");
    void field.enter();
    await wait(0);
    await request(0).fail(err);
    return field;
  }

  it("keeps the value with a reason, and saves it on trying again", async () => {
    const field = await failOnce();
    expect(field.value()).toBe("b");
    expect(field.view()).toEqual({
      error: FAILURE,
      isFailed: true,
      isUnsaved: true,
      status: "idle",
    });

    await wait(LONG);
    expect(sent(), "it does not try again by itself").toEqual(["b"]);

    void field.enter();
    await wait(0);
    expect(field.view()).toMatchObject({ error: null, isUnsaved: false, status: "saving" });
    await request(1).succeed();
    expect(sent()).toEqual(["b", "b"]);
    expect(field.view()).toMatchObject({ isFailed: false, status: "saved" });
  });

  it("tries again on leaving the field and with the next edit", async () => {
    const field = await failOnce();

    field.leave();
    await wait(0);
    await request(1).fail(REFUSED);
    field.change("c");
    expect(field.view().error).toBeNull();
    await wait(autosaveWait.choice);

    expect(sent()).toEqual(["b", "b", "c"]);
  });

  it("does not try again because the field was left before the answer", async () => {
    const field = openField();
    field.change("b");
    void field.enter();
    await wait(0);
    field.leave();

    await request(0).fail(REFUSED);
    await wait(LONG);

    expect(sent()).toEqual(["b"]);
    expect(field.view().isFailed).toBe(true);
  });

  it("does not hold back what was typed meanwhile", async () => {
    const field = openField();
    field.change("b");
    void field.enter();
    await wait(0);
    field.change("c");
    await request(0).fail(REFUSED);
    expect(field.view()).toMatchObject({ error: null, status: "saving" });
    await wait(autosaveWait.choice);

    expect(sent()).toEqual(["b", "c"]);
  });

  it("sends nothing for an edit undone after a refusal", async () => {
    const field = await failOnce(REFUSED);

    field.change("a");
    await wait(LONG);

    expect(sent()).toEqual(["b"]);
    expect(isUnfinished()).toBe(false);
  });

  it("sends an edit undone after a lost answer, for the server may have stored the edit", async () => {
    const field = await failOnce(LOST);

    field.change("a");
    await wait(autosaveWait.choice);
    await request(1).succeed();
    await wait(LONG);

    expect(sent()).toEqual(["b", "a"]);
    expect(field.view()).toMatchObject({ isUnsaved: false, status: "idle" });
  });

  it("is over once the stored value turns out to be the typed one", async () => {
    const field = await failOnce(LOST);

    field.store("b");

    expect(field.view()).toMatchObject({ error: null, isUnsaved: false });
    expect(isUnfinished()).toBe(false);
  });
});

describe("leaving the page", () => {
  it("finishes the save and stays quiet when it works", async () => {
    const field = openField();
    field.change("b");

    field.leavePage();
    await wait(0);
    expect(isUnfinished()).toBe(true);
    await request(0).succeed();

    expect(sent()).toEqual(["b"]);
    expect(isUnfinished()).toBe(false);
    expect(field.onFailedAfterLeaving).not.toHaveBeenCalled();
  });

  it("sends the latest value after the one on its way, and reports only its failure", async () => {
    const field = openField();
    field.change("b");
    await wait(autosaveWait.choice);
    field.change("c");

    field.leavePage();
    await request(0).fail(REFUSED);
    expect(sent()).toEqual(["b", "c"]);
    expect(field.onFailedAfterLeaving).not.toHaveBeenCalled();

    await request(1).fail(REFUSED);
    expect(field.onFailedAfterLeaving).toHaveBeenCalledOnce();
    expect(isUnfinished(), "nothing is left to wait for").toBe(false);
  });

  it("does not send a failed value again, which the user agreed to lose", async () => {
    const field = openField();
    field.change("b");
    void field.enter();
    await wait(0);
    await request(0).fail(REFUSED);

    await turnTab("hidden");
    field.leavePage();
    await wait(LONG);

    expect(sent()).toEqual(["b"]);
    expect(isUnfinished()).toBe(false);
  });

  it("lets the caller finish every save first", async () => {
    const field = openField({ waitMs: autosaveWait.leaving });
    const other = openField();
    field.change("b");
    other.change("c");
    let isFinished = false;

    void finishSaves().then(() => {
      isFinished = true;
    });
    await wait(0);
    expect(sent()).toEqual(["b", "c"]);
    await request(0).succeed();
    expect(isFinished).toBe(false);
    await request(1).succeed();

    expect(isFinished).toBe(true);
  });
});

describe("a stored value that changes elsewhere", () => {
  it("shows in an untouched field, and never replaces an edit", async () => {
    const field = openField();
    field.store("colleague");
    expect(field.value()).toBe("colleague");

    field.change("mine");
    field.store("colleague again");
    expect(field.value()).toBe("mine");
    await wait(autosaveWait.choice);
    field.store("and again");
    expect(field.value()).toBe("mine");

    await request(0).succeed();
    expect(field.value()).toBe("mine");
  });

  it("is not taken from an answer read before the last save", async () => {
    const field = openField();
    field.change("b");
    void field.enter();
    await wait(0);
    await request(0).succeed();
    field.change("c");
    void field.enter();
    await wait(0);
    await request(1).succeed();

    field.store("b");
    expect(field.value()).toBe("c");
    field.store("c");
    field.store("b");
    expect(field.value(), "now a colleague wrote it").toBe("b");
  });
});

describe("text around the value", () => {
  it("stays as typed while the user is in the field, and is tidied on leaving", async () => {
    const field = openField();
    field.change("Ann ");
    await wait(autosaveWait.choice);
    await request(0).succeed();
    expect(sent()).toEqual(["Ann"]);
    field.store("Ann");
    expect(field.value(), "the user may go on to the last name").toBe("Ann ");

    field.leave();
    expect(field.value()).toBe("Ann");
    await wait(LONG);
    expect(sent()).toEqual(["Ann"]);
  });

  it("follows what the server made of the value", async () => {
    const field = openField({ waitMs: autosaveWait.leaving });
    field.change("acme.com");
    void field.enter();
    await wait(0);

    await request(0).succeed("https://acme.com");

    expect(field.value()).toBe("https://acme.com");
    expect(field.view().status).toBe("saved");
  });
});

type Step =
  | { field: 0 | 1; kind: "change"; value: string }
  | { field: 0 | 1; kind: "enter" | "leave" }
  | { kind: "answer"; outcome: "lost" | "ok" | "refused" | "stored but lost" }
  | { kind: "refetch" }
  | { kind: "wait"; ms: number };

const fieldIndex = fc.constantFrom<0 | 1>(0, 1);
const step: fc.Arbitrary<Step> = fc.oneof(
  fc.record({
    field: fieldIndex,
    kind: fc.constant("change" as const),
    value: fc.constantFrom("a", "b", "c", "c ", " "),
  }),
  fc.record({ field: fieldIndex, kind: fc.constantFrom("enter" as const, "leave" as const) }),
  fc.record({
    kind: fc.constant("answer" as const),
    outcome: fc.constantFrom("lost", "ok", "refused", "stored but lost"),
  }),
  fc.record({ kind: fc.constant("refetch" as const) }),
  fc.record({ kind: fc.constant("wait" as const), ms: fc.constantFrom(500, 1000, 5000) }),
);

describe("any order of edits, answers and failures", () => {
  it("ends with the last valid edits stored, one request at a time, and never shows anything but the last edit", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.tuple(
          fc.constantFrom(...Object.values(autosaveWait)),
          fc.constantFrom(...Object.values(autosaveWait)),
        ),
        fc.array(step, { maxLength: 30, size: "max" }),
        async (waits, steps) => {
          requests = [];
          const scope = `any-order-${(scopes += 1)}`;
          const server = ["a", "a"];
          let running = 0;
          const line: { answer?: (outcome: string) => void } = {};

          const fields = waits.map((waitMs, index) => {
            const input: FieldSaverInput<string> = {
              failureText: () => FAILURE,
              onFailedAfterLeaving: () => undefined,
              save: (value) =>
                new Promise((resolve, reject) => {
                  running += 1;
                  expect(running).toBe(1);
                  expect(check(value)).toEqual({ ok: true, value });
                  line.answer = (outcome) => {
                    running -= 1;
                    delete line.answer;

                    if (outcome === "ok" || outcome === "stored but lost") {
                      server[index] = value;
                    }

                    if (outcome === "ok") {
                      resolve(value);
                    } else {
                      reject(outcome === "refused" ? REFUSED : LOST);
                    }
                  };
                }),
              savedValue: "a",
              scope,
              validate: check,
              waitMs,
            };
            const field = new FieldSaver(input);
            const leavePage = field.open();
            return {
              field,
              leavePage,
              refetch: () => field.update({ ...input, savedValue: server[index] ?? "" }),
            };
          });
          const edits = ["a", "a"];

          for (const taken of steps) {
            if (taken.kind === "answer") {
              line.answer?.(taken.outcome);
              await wait(0);
            } else if (taken.kind === "refetch") {
              fields.forEach(({ refetch }) => refetch());
            } else if (taken.kind === "wait") {
              await wait(taken.ms);
            } else {
              const field = fields[taken.field]?.field;

              if (taken.kind === "change") {
                edits[taken.field] = taken.value;
                field?.change(taken.value);
              } else if (taken.kind === "enter") {
                void field?.flush();
              } else {
                field?.leave();
              }
            }

            fields.forEach(({ field }, index) => {
              expect(field.store.getState().draft.trim()).toBe(edits[index]?.trim());
            });
          }

          fields.forEach(({ field }) => void field.flush());
          fields.forEach(({ leavePage }) => leavePage());

          for (let turn = 0; turn < 4; turn += 1) {
            line.answer?.("ok");
            await wait(0);
          }

          edits.forEach((edit, index) => {
            const last = check(edit);

            if (last.ok) {
              expect(server[index]).toBe(last.value);
            }
          });
          expect(isUnfinished()).toBe(false);
        },
      ),
      { numRuns: 1000 },
    );
  });
});

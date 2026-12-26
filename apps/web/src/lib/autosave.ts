import { httpStatus, time } from "@huglead/shared/constants";
import { hashKey } from "@tanstack/react-query";
import { createStore, type StoreApi } from "zustand/vanilla";
import { ApiError } from "./api-response";
import { inTurn } from "./turns";
import { trackSave } from "./unsaved-changes";

// How long a change waits before it is sent. `leaving` never sends while the user is in the field.
export const autosaveWait = {
  choice: time.ONE_SECOND,
  leaving: null,
  text: 5 * time.ONE_SECOND,
} as const;

const SAVED_VISIBLE_MS = 3 * time.ONE_SECOND;

const SAVED_FADE_MS = 200;

export type AutosavePhase = "fading" | "idle" | "saved" | "saving";

export type AutosaveCheck<T> = { error: string; ok: false } | { ok: true; value: T };

export interface FieldSaverInput<T> {
  failureText: (err: unknown) => string;
  onFailedAfterLeaving: () => void;
  save: (value: T) => Promise<T>;
  savedValue: T;
  scope: string;
  validate?: (draft: T) => AutosaveCheck<T>;
  waitMs: number | null;
}

interface FieldState<T> {
  draft: T;
  failure: string | null;
  isReasonShown: boolean;
  isSavedUnsure: boolean;
  isSending: boolean;
  isWaiting: boolean;
  saved: T;
  savedMark: Exclude<AutosavePhase, "saving">;
}

type Verdict<T> =
  { kind: "invalid"; reason: string } | { kind: "pending"; value: T } | { kind: "stored" };

interface FieldView {
  error: string | null;
  isFailed: boolean;
  isUnsaved: boolean;
  status: AutosavePhase;
}

function isSame<T>(left: T, right: T): boolean {
  return hashKey([left]) === hashKey([right]);
}

// Anything but a refusal may have been stored before its answer got lost.
function isRefusal(err: unknown): boolean {
  return err instanceof ApiError && err.status < httpStatus.INTERNAL_SERVER_ERROR;
}

function judge<T>(
  { draft, isSavedUnsure, saved }: FieldState<T>,
  validate: FieldSaverInput<T>["validate"],
): Verdict<T> {
  const checked: AutosaveCheck<T> = validate?.(draft) ?? { ok: true, value: draft };

  if (!checked.ok) {
    return isSame(draft, saved) ? { kind: "stored" } : { kind: "invalid", reason: checked.error };
  }

  return isSame(checked.value, saved) && !isSavedUnsure
    ? { kind: "stored" }
    : { kind: "pending", value: checked.value };
}

export function fieldView<T>(
  state: FieldState<T>,
  validate: FieldSaverInput<T>["validate"],
): FieldView {
  const verdict = judge(state, validate);
  const { failure, isReasonShown, isSending, isWaiting, savedMark } = state;
  const isInvalid = verdict.kind === "invalid";

  return {
    error: failure ?? (isInvalid && isReasonShown ? verdict.reason : null),
    isFailed: failure !== null,
    isUnsaved: isInvalid || failure !== null,
    status: isSending || (isWaiting && verdict.kind === "pending") ? "saving" : savedMark,
  };
}

// Saves one field by itself. `useAutosave` ties it to a component.
export class FieldSaver<T> {
  public readonly store: StoreApi<FieldState<T>>;
  private input: FieldSaverInput<T>;
  private isDue = false;
  private isInField = false;
  private isOnPage = false;
  private isQueued = false;
  private markTimer: ReturnType<typeof setTimeout> | undefined;
  private ownSaves: T[] = [];
  private seen: T;
  private stopTracking: (() => void) | null = null;
  private turn = Promise.resolve();
  private waitTimer: ReturnType<typeof setTimeout> | undefined;

  public constructor(input: FieldSaverInput<T>) {
    this.input = input;
    this.seen = input.savedValue;
    this.store = createStore<FieldState<T>>()(() => ({
      draft: input.savedValue,
      failure: null,
      isReasonShown: false,
      isSavedUnsure: false,
      isSending: false,
      isWaiting: false,
      saved: input.savedValue,
      savedMark: "idle",
    }));
  }

  // Follows the page: call the returned function when the user leaves it.
  public open(): () => void {
    const listeners = new AbortController();

    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.visibilityState === "hidden") {
          this.sendPending();
        }
      },
      { signal: listeners.signal },
    );
    this.isOnPage = true;
    this.track();

    return () => {
      listeners.abort();
      this.isOnPage = false;
      this.sendPending();
      this.track();
    };
  }

  public update(input: FieldSaverInput<T>): void {
    const { savedValue } = input;
    this.input = input;

    if (isSame(this.seen, savedValue)) {
      return;
    }

    this.seen = savedValue;
    const ownSave = this.ownSaves.findIndex((value) => isSame(value, savedValue));

    // An answer read before this field's last save says nothing new.
    if (ownSave !== -1 && ownSave < this.ownSaves.length - 1) {
      return;
    }

    const isNews = !isSame(this.state.saved, savedValue);
    const isUntouched = !this.state.isSending && this.verdict.kind === "stored";
    this.ownSaves = [];
    this.set({ isSavedUnsure: false, saved: savedValue });

    if (isNews && isUntouched) {
      this.set({ draft: savedValue });
    } else if (this.verdict.kind === "stored") {
      this.set({ failure: null });
    }
  }

  public change(draft: T, waitMs = this.input.waitMs): void {
    clearTimeout(this.waitTimer);
    clearTimeout(this.markTimer);
    this.isDue = false;
    this.isInField = true;
    this.set({
      draft,
      failure: null,
      isReasonShown: false,
      isWaiting: waitMs !== null,
      savedMark: "idle",
    });

    if (waitMs !== null) {
      this.waitTimer = setTimeout(() => void this.flush(), waitMs);
    }
  }

  // Sends what is pending now, also after a failure. Resolves once it is answered.
  public flush(): Promise<void> {
    const { kind } = this.verdict;
    const isPending = kind === "pending";
    const isSending = this.state.isSending || isPending;

    clearTimeout(this.waitTimer);
    this.isDue = true;
    this.set({ failure: null, isReasonShown: kind === "invalid", isSending, isWaiting: false });

    if (isSending && !this.isQueued) {
      this.isQueued = true;
      this.turn = inTurn(this.input.scope, () => this.takeTurn());
    }

    return this.turn;
  }

  // Sends what is pending, and tidies the text now that the user is out of the field.
  public leave(): void {
    this.isInField = false;

    if (this.verdict.kind === "stored") {
      this.set({ draft: this.state.saved });
    }

    void this.flush();
  }

  private get state(): FieldState<T> {
    return this.store.getState();
  }

  private get verdict(): Verdict<T> {
    return judge(this.state, this.input.validate);
  }

  // What was typed since the last flush waits for the next one.
  private get dueValue(): { value: T } | null {
    const { verdict } = this;

    return this.isDue && this.state.failure === null && verdict.kind === "pending" ? verdict : null;
  }

  private sendPending(): void {
    if (this.state.failure === null) {
      void this.flush();
    }
  }

  private async takeTurn(): Promise<void> {
    const due = this.dueValue;
    this.isQueued = false;

    if (due !== null) {
      await this.send(due.value);
    }

    this.set({ isSending: this.isQueued && this.dueValue !== null });
  }

  private async send(value: T): Promise<void> {
    const { draft } = this.state;
    this.isDue = false;

    try {
      this.handleSaved(await this.input.save(value), draft);
    } catch (err) {
      this.handleFailure(err, draft);
    }
  }

  private handleSaved(saved: T, sent: T): void {
    this.ownSaves = isSame(saved, this.seen) ? [] : [...this.ownSaves, saved];
    this.set({ isSavedUnsure: false, saved });
    const isStored = this.verdict.kind === "stored";

    // "Ann " stays as typed while the user may be on the way to "Ann Lee".
    if (isSame(this.state.draft, sent) && !(isStored && this.isInField)) {
      this.set({ draft: saved });
    }

    if (this.verdict.kind === "stored" && this.isOnPage) {
      this.showSavedMark();
    }
  }

  private handleFailure(err: unknown, sent: T): void {
    const failure = this.input.failureText(err);
    this.set({ isSavedUnsure: this.state.isSavedUnsure || !isRefusal(err) });

    if (!isSame(this.state.draft, sent)) {
      return;
    }

    this.set({ failure });

    if (!this.isOnPage) {
      this.input.onFailedAfterLeaving();
    }
  }

  private showSavedMark(): void {
    clearTimeout(this.markTimer);
    this.set({ savedMark: "saved" });
    this.markTimer = setTimeout(() => {
      this.set({ savedMark: "fading" });
      this.markTimer = setTimeout(() => this.set({ savedMark: "idle" }), SAVED_FADE_MS);
    }, SAVED_VISIBLE_MS);
  }

  private set(changes: Partial<FieldState<T>>): void {
    this.store.setState(changes);
    this.track();
  }

  private track(): void {
    if (this.state.isSending || (this.isOnPage && this.verdict.kind === "pending")) {
      this.stopTracking ??= trackSave(() => this.flush());
    } else {
      this.stopTracking?.();
      this.stopTracking = null;
    }
  }
}

"use client";

import { time } from "@automark/shared/constants";
import { usePresence } from "@automark/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type * as z from "zod";

const TEXT_SAVE_DELAY_MS = time.ONE_SECOND;

const SAVED_VISIBLE_MS = 3 * time.ONE_SECOND;

const SAVED_FADE_MS = 200;

export type AutosavePhase = "idle" | "saving" | "saved" | "fading";

export type AutosaveKind = "choice" | "text";

export type AutosaveCheck<T> = { error: string; ok: false } | { ok: true; value: T };

type SavedMark = "fading" | "none" | "shown";

interface AutosaveState<T> {
  draft: T;
  saved: T;
  savedMark: SavedMark;
  saving: boolean;
  serverError: string | null;
}

type AutosaveStateUpdate<T> = (prev: AutosaveState<T>) => AutosaveState<T>;

interface PendingValue<T> {
  value: T;
}

export interface UseAutosaveInput<T> {
  equals?: (left: T, right: T) => boolean;
  kind: AutosaveKind;
  onError: (err: unknown) => string | null;
  onLeaveError?: (message: string) => void;
  save: (value: T) => Promise<T>;
  savedValue: T;
  validate?: (draft: T) => AutosaveCheck<T>;
}

export interface Autosave<T> {
  change: (value: T) => void;
  commit: (value: T) => void;
  error: string | null;
  flush: () => void;
  reset: () => void;
  status: AutosavePhase;
  value: T;
}

function initialState<T>(savedValue: T): AutosaveState<T> {
  return {
    draft: savedValue,
    saved: savedValue,
    savedMark: "none",
    saving: false,
    serverError: null,
  };
}

export function checkWithSchema<T>(schema: z.ZodType<T>, draft: unknown): AutosaveCheck<T> {
  const parsed = schema.safeParse(draft);

  if (parsed.success) {
    return { ok: true, value: parsed.data };
  }

  return { error: parsed.error.issues[0]?.message ?? "", ok: false };
}

function toStatus<T>(state: AutosaveState<T>): AutosavePhase {
  if (state.saving) {
    return "saving";
  }

  if (state.savedMark === "shown") {
    return "saved";
  }

  return state.savedMark === "fading" ? "fading" : "idle";
}

export function useAutosave<T>(input: UseAutosaveInput<T>): Autosave<T> {
  const { kind, savedValue } = input;
  const { exiting } = usePresence();
  const [state, setState] = useState(() => initialState(savedValue));
  const optionsRef = useRef(input);
  const stateRef = useRef(state);
  const activeRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const markTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlightRef = useRef(false);
  const queuedRef = useRef(false);

  useEffect(() => {
    optionsRef.current = input;
  });

  const same = useCallback((left: T, right: T): boolean => {
    const equals = optionsRef.current.equals;

    return equals === undefined ? Object.is(left, right) : equals(left, right);
  }, []);

  const check = useCallback((draft: T): AutosaveCheck<T> => {
    const validate = optionsRef.current.validate;

    return validate === undefined ? { ok: true, value: draft } : validate(draft);
  }, []);

  const pendingValue = useCallback(
    (current: AutosaveState<T>): PendingValue<T> | null => {
      const checked = check(current.draft);

      return checked.ok && !same(checked.value, current.saved) ? { value: checked.value } : null;
    },
    [check, same],
  );

  const update = useCallback((next: AutosaveStateUpdate<T>) => {
    const updated = next(stateRef.current);

    if (updated === stateRef.current) {
      return;
    }

    stateRef.current = updated;

    if (activeRef.current) {
      setState(updated);
    }
  }, []);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const clearMark = useCallback(() => {
    if (markTimerRef.current !== null) {
      clearTimeout(markTimerRef.current);
      markTimerRef.current = null;
    }

    update((prev) => (prev.savedMark === "none" ? prev : { ...prev, savedMark: "none" }));
  }, [update]);

  const showSavedMark = useCallback(() => {
    update((prev) => ({ ...prev, savedMark: "shown" }));

    markTimerRef.current = setTimeout(() => {
      update((prev) => ({ ...prev, savedMark: "fading" }));

      markTimerRef.current = setTimeout(() => {
        markTimerRef.current = null;
        update((prev) => ({ ...prev, savedMark: "none" }));
      }, SAVED_FADE_MS);
    }, SAVED_VISIBLE_MS);
  }, [update]);

  const saveOnce = useCallback(
    async (value: T, sentDraft: T): Promise<void> => {
      try {
        const saved = await optionsRef.current.save(value);
        const settled = same(stateRef.current.draft, sentDraft);

        update((prev) =>
          settled ? { ...prev, draft: saved, saved, serverError: null } : { ...prev, saved },
        );

        if (settled) {
          showSavedMark();
        }
      } catch (err) {
        const message = optionsRef.current.onError(err);

        if (!activeRef.current) {
          if (message === null) {
            return;
          }

          const onLeaveError = optionsRef.current.onLeaveError;

          if (onLeaveError === undefined) {
            toast.error(message);
          } else {
            onLeaveError(message);
          }

          return;
        }

        update((prev) => {
          if (!same(prev.draft, sentDraft)) {
            return prev;
          }

          return kind === "choice"
            ? { ...prev, draft: prev.saved, serverError: message }
            : { ...prev, serverError: message };
        });
      }
    },
    [kind, same, showSavedMark, update],
  );

  const send = useCallback(async (): Promise<void> => {
    clearTimer();

    if (inFlightRef.current) {
      queuedRef.current = true;
      return;
    }

    let next = pendingValue(stateRef.current);

    while (next !== null) {
      const sentDraft = stateRef.current.draft;

      inFlightRef.current = true;
      queuedRef.current = false;
      clearMark();
      update((prev) => ({ ...prev, saving: true, serverError: null }));

      await saveOnce(next.value, sentDraft);

      inFlightRef.current = false;
      next =
        queuedRef.current && !same(stateRef.current.draft, sentDraft)
          ? pendingValue(stateRef.current)
          : null;
    }

    update((prev) => (prev.saving ? { ...prev, saving: false } : prev));
  }, [clearMark, clearTimer, pendingValue, same, saveOnce, update]);

  const flush = useCallback(() => {
    void send();
  }, [send]);

  const edit = useCallback(
    (value: T) => {
      clearTimer();
      clearMark();
      update((prev) => ({ ...prev, draft: value, serverError: null }));
    },
    [clearMark, clearTimer, update],
  );

  const change = useCallback(
    (value: T) => {
      edit(value);

      if (inFlightRef.current || pendingValue(stateRef.current) !== null) {
        timerRef.current = setTimeout(flush, TEXT_SAVE_DELAY_MS);
      }
    },
    [edit, flush, pendingValue],
  );

  const commit = useCallback(
    (value: T) => {
      edit(value);
      flush();
    },
    [edit, flush],
  );

  const reset = useCallback(() => {
    clearTimer();
    update((prev) => ({ ...prev, draft: prev.saved, serverError: null }));
  }, [clearTimer, update]);

  const flushRef = useRef(flush);

  useEffect(() => {
    flushRef.current = flush;
  });

  const leave = useCallback(() => {
    if (!activeRef.current) {
      return;
    }

    activeRef.current = false;

    if (markTimerRef.current !== null) {
      clearTimeout(markTimerRef.current);
      markTimerRef.current = null;
    }

    flushRef.current();
  }, []);

  useEffect(() => {
    activeRef.current = true;

    return leave;
  }, [leave]);

  useEffect(() => {
    if (exiting) {
      leave();
    }
  }, [exiting, leave]);

  useEffect(() => {
    update((prev) => {
      if (same(prev.saved, savedValue)) {
        return prev;
      }

      const keepDraft = inFlightRef.current || !check(prev.draft).ok || pendingValue(prev) !== null;

      return { ...prev, draft: keepDraft ? prev.draft : savedValue, saved: savedValue };
    });
  }, [check, pendingValue, same, savedValue, update]);

  const checked = input.validate?.(state.draft);

  return {
    change,
    commit,
    error: checked === undefined || checked.ok ? state.serverError : checked.error,
    flush,
    reset,
    status: toStatus(state),
    value: state.draft,
  };
}

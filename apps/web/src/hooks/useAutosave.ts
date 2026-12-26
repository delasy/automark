"use client";

import { usePresence } from "@huglead/ui";
import { useEffect, useState, type FocusEvent } from "react";
import type * as z from "zod";
import { useStore } from "zustand";
import { toastSaveFailed, type SettingsPage } from "../components/forms/SaveFailedToast";
import {
  FieldSaver,
  fieldView,
  type AutosaveCheck,
  type AutosavePhase,
  type FieldSaverInput,
} from "../lib/autosave";
import { useUnsavedChanges } from "./useUnsavedChanges";

export interface UseAutosaveInput<T> extends Omit<FieldSaverInput<T>, "onFailedAfterLeaving"> {
  page: SettingsPage;
}

export interface Autosave<T> {
  // `waitMs` is for a change that waits differently from the field, such as a removed row.
  change: (value: T, waitMs?: number | null) => void;
  error: string | null;
  // For Enter: saves now, with the user still in the field.
  flush: () => void;
  // Given a blur, does nothing while the focus stays inside the element that listens for it.
  leave: (event?: FocusEvent<HTMLElement>) => void;
  retry: (() => void) | null;
  status: AutosavePhase;
  value: T;
}

export function checkWithSchema<T>(schema: z.ZodType<T>, draft: unknown): AutosaveCheck<T> {
  const parsed = schema.safeParse(draft);

  if (parsed.success) {
    return { ok: true, value: parsed.data };
  }

  return { error: parsed.error.issues[0]?.message ?? "", ok: false };
}

function staysInside({ currentTarget, relatedTarget }: FocusEvent<HTMLElement>): boolean {
  return relatedTarget instanceof Node && currentTarget.contains(relatedTarget);
}

export function useAutosave<T>({ page, ...rest }: UseAutosaveInput<T>): Autosave<T> {
  const input = { ...rest, onFailedAfterLeaving: () => toastSaveFailed(page) };
  const { exiting } = usePresence();
  const [field] = useState(() => new FieldSaver(input));
  const state = useStore(field.store);
  const { error, isFailed, isUnsaved, status } = fieldView(state, input.validate);

  useUnsavedChanges(isUnsaved);

  useEffect(() => field.update(input));

  useEffect(() => (exiting ? undefined : field.open()), [exiting, field]);

  const flush = () => void field.flush();

  return {
    change: (value, waitMs) => field.change(value, waitMs),
    error,
    flush,
    leave: (event) => {
      if (event === undefined || !staysInside(event)) {
        field.leave();
      }
    },
    retry: isFailed ? flush : null,
    status,
    value: state.draft,
  };
}

"use client";

import { useEffect } from "react";
import { useStore } from "zustand";
import {
  hasSeveralUnsavedForms,
  isAskingToLeave,
  trackUnsavedForm,
  unsavedChangesStore,
} from "../lib/unsaved-changes";

export function useUnsavedChanges(isUnsaved: boolean): void {
  useEffect(() => (isUnsaved ? trackUnsavedForm() : undefined), [isUnsaved]);
}

export function useHasSeveralUnsavedForms(): boolean {
  return useStore(unsavedChangesStore, hasSeveralUnsavedForms);
}

export function useIsAskingToLeave(): boolean {
  return useStore(unsavedChangesStore, isAskingToLeave);
}

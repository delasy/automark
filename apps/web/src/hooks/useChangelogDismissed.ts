"use client";

import { useSyncExternalStore } from "react";
import * as z from "zod";
import { reportError } from "../lib/error-reporting";
import { safeGetItem, safeSetItem } from "../lib/storage";
import { storageKeys } from "../lib/storage-keys";

export interface UseChangelogDismissed {
  dismiss: (id: string) => void;
  dismissedIds: ReadonlySet<string> | null;
}

type Listener = () => void;
type DismissedSnapshot = ReadonlySet<string> | null;

const dismissedIdsSchema = z.array(z.string());

const listeners = new Set<Listener>();
let dismissedIds: ReadonlySet<string> | null = null;

function subscribe(listener: Listener): () => void {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

function readDismissedIds(): ReadonlySet<string> {
  const raw = safeGetItem(storageKeys.changelogDismissed);

  if (raw === null) {
    return new Set();
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    reportError(err, {
      extra: { stage: "changelog-dismissed-parse", key: storageKeys.changelogDismissed },
    });

    return new Set();
  }

  const result = dismissedIdsSchema.safeParse(parsed);
  return result.success ? new Set(result.data) : new Set();
}

function getSnapshot(): ReadonlySet<string> {
  if (dismissedIds === null) {
    dismissedIds = readDismissedIds();
  }

  return dismissedIds;
}

function getServerSnapshot(): DismissedSnapshot {
  return null;
}

function dismiss(id: string): void {
  const next = new Set(getSnapshot());
  next.add(id);
  dismissedIds = next;
  safeSetItem(storageKeys.changelogDismissed, JSON.stringify([...next]));
  listeners.forEach((l) => l());
}

export function useChangelogDismissed(): UseChangelogDismissed {
  const value = useSyncExternalStore<DismissedSnapshot>(subscribe, getSnapshot, getServerSnapshot);

  return { dismiss, dismissedIds: value };
}

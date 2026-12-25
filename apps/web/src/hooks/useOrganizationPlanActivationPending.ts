"use client";

import { time } from "@huglead/shared/constants";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { safeGetItem, safeRemoveItem, safeSetItem } from "../lib/storage";
import { organizationPlanActivationPendingKey } from "../lib/storage-keys";

export type ActivationPollPace = "fast" | "slow";

interface ActivationPendingSnapshot {
  isPending: boolean;
  pollPace: ActivationPollPace | null;
  pollUntil: number | null;
}

export interface UseOrganizationPlanActivationPending {
  clear: () => void;
  isPending: boolean;
  pollPace: ActivationPollPace | null;
  start: () => void;
  timedOut: boolean;
}

type Listener = () => void;

export const ACTIVATION_POLL_TIMEOUT_MS = time.TWO_MINUTES;
export const ACTIVATION_POLL_MAX_MS = time.TEN_SECONDS;
export const ACTIVATION_PENDING_MAX_AGE_MS = time.ONE_DAY * 3;
const IDLE_SNAPSHOT: ActivationPendingSnapshot = {
  isPending: false,
  pollPace: null,
  pollUntil: null,
};

const listenersByOrganization = new Map<string, Set<Listener>>();
const snapshotsByOrganization = new Map<string, ActivationPendingSnapshot>();

function createSnapshot(pollUntil: number | null): ActivationPendingSnapshot {
  if (pollUntil === null) {
    return IDLE_SNAPSHOT;
  }

  return {
    isPending: true,
    pollPace: pollUntil <= Date.now() ? "slow" : "fast",
    pollUntil,
  };
}

function readPollUntil(organizationId: string): number | null {
  const key = organizationPlanActivationPendingKey(organizationId);
  const raw = safeGetItem(key);

  if (raw === null) {
    return null;
  }

  const pollUntil = Number(raw);

  if (!Number.isFinite(pollUntil) || Date.now() - pollUntil > ACTIVATION_PENDING_MAX_AGE_MS) {
    safeRemoveItem(key);
    return null;
  }

  return pollUntil;
}

function getSnapshot(organizationId: string): ActivationPendingSnapshot {
  const snapshot = snapshotsByOrganization.get(organizationId);

  if (snapshot !== undefined) {
    return snapshot;
  }

  const initialSnapshot = createSnapshot(readPollUntil(organizationId));
  snapshotsByOrganization.set(organizationId, initialSnapshot);
  return initialSnapshot;
}

function updateSnapshot(organizationId: string, pollUntil: number | null): void {
  snapshotsByOrganization.set(organizationId, createSnapshot(pollUntil));
  listenersByOrganization.get(organizationId)?.forEach((listener) => listener());
}

function subscribe(organizationId: string, listener: Listener): () => void {
  const listeners = listenersByOrganization.get(organizationId) ?? new Set<Listener>();
  listeners.add(listener);
  listenersByOrganization.set(organizationId, listeners);

  return () => {
    listeners.delete(listener);

    if (listeners.size === 0) {
      listenersByOrganization.delete(organizationId);
    }
  };
}

export function useOrganizationPlanActivationPending(
  organizationId: string,
): UseOrganizationPlanActivationPending {
  const getOrganizationSnapshot = useCallback(() => getSnapshot(organizationId), [organizationId]);

  const subscribeToOrganization = useCallback(
    (listener: Listener) => subscribe(organizationId, listener),
    [organizationId],
  );

  const snapshot = useSyncExternalStore(
    subscribeToOrganization,
    getOrganizationSnapshot,
    () => IDLE_SNAPSHOT,
  );

  useEffect(() => {
    if (snapshot.pollPace !== "fast" || snapshot.pollUntil === null) {
      return undefined;
    }

    const timeoutId = window.setTimeout(
      () => updateSnapshot(organizationId, snapshot.pollUntil),
      Math.max(0, snapshot.pollUntil - Date.now()) + 1,
    );

    return () => window.clearTimeout(timeoutId);
  }, [snapshot.pollPace, snapshot.pollUntil, organizationId]);

  const clear = useCallback(() => {
    safeRemoveItem(organizationPlanActivationPendingKey(organizationId));
    updateSnapshot(organizationId, null);
  }, [organizationId]);

  const start = useCallback(() => {
    const pollUntil = Date.now() + ACTIVATION_POLL_TIMEOUT_MS;
    safeSetItem(organizationPlanActivationPendingKey(organizationId), String(pollUntil));
    updateSnapshot(organizationId, pollUntil);
  }, [organizationId]);

  return {
    clear,
    isPending: snapshot.isPending,
    pollPace: snapshot.pollPace,
    start,
    timedOut: snapshot.pollPace === "slow",
  };
}

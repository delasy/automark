"use client";

import { time } from "@huglead/shared/constants";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { safeGetItem, safeRemoveItem, safeSetItem } from "../lib/storage";
import { teamPlanActivationPendingKey } from "../lib/storage-keys";

export type ActivationPollPace = "fast" | "slow";

interface ActivationPendingSnapshot {
  isPending: boolean;
  pollPace: ActivationPollPace | null;
  pollUntil: number | null;
}

export interface UseTeamPlanActivationPending {
  clear: () => void;
  isPending: boolean;
  pollPace: ActivationPollPace | null;
  start: () => void;
  timedOut: boolean;
}

type Listener = () => void;

export const ACTIVATION_POLL_TIMEOUT_MS = time.TWO_MINUTES;
export const ACTIVATION_POLL_MAX_MS = time.TEN_SECONDS;
// Paddle retries a webhook for about two days, so after three no confirmation is still coming.
export const ACTIVATION_PENDING_MAX_AGE_MS = time.ONE_DAY * 3;
const IDLE_SNAPSHOT: ActivationPendingSnapshot = {
  isPending: false,
  pollPace: null,
  pollUntil: null,
};

const listenersByTeam = new Map<string, Set<Listener>>();
const snapshotsByTeam = new Map<string, ActivationPendingSnapshot>();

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

function readPollUntil(teamId: string): number | null {
  const key = teamPlanActivationPendingKey(teamId);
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

function getSnapshot(teamId: string): ActivationPendingSnapshot {
  const snapshot = snapshotsByTeam.get(teamId);

  if (snapshot !== undefined) {
    return snapshot;
  }

  const initialSnapshot = createSnapshot(readPollUntil(teamId));
  snapshotsByTeam.set(teamId, initialSnapshot);
  return initialSnapshot;
}

function updateSnapshot(teamId: string, pollUntil: number | null): void {
  snapshotsByTeam.set(teamId, createSnapshot(pollUntil));
  listenersByTeam.get(teamId)?.forEach((listener) => listener());
}

function subscribe(teamId: string, listener: Listener): () => void {
  const listeners = listenersByTeam.get(teamId) ?? new Set<Listener>();
  listeners.add(listener);
  listenersByTeam.set(teamId, listeners);

  return () => {
    listeners.delete(listener);

    if (listeners.size === 0) {
      listenersByTeam.delete(teamId);
    }
  };
}

export function useTeamPlanActivationPending(teamId: string): UseTeamPlanActivationPending {
  const getTeamSnapshot = useCallback(() => getSnapshot(teamId), [teamId]);

  const subscribeToTeam = useCallback(
    (listener: Listener) => subscribe(teamId, listener),
    [teamId],
  );

  const snapshot = useSyncExternalStore(subscribeToTeam, getTeamSnapshot, () => IDLE_SNAPSHOT);

  useEffect(() => {
    if (snapshot.pollPace !== "fast" || snapshot.pollUntil === null) {
      return undefined;
    }

    const timeoutId = window.setTimeout(
      () => updateSnapshot(teamId, snapshot.pollUntil),
      Math.max(0, snapshot.pollUntil - Date.now()) + 1,
    );

    return () => window.clearTimeout(timeoutId);
  }, [snapshot.pollPace, snapshot.pollUntil, teamId]);

  const clear = useCallback(() => {
    safeRemoveItem(teamPlanActivationPendingKey(teamId));
    updateSnapshot(teamId, null);
  }, [teamId]);

  const start = useCallback(() => {
    const pollUntil = Date.now() + ACTIVATION_POLL_TIMEOUT_MS;
    safeSetItem(teamPlanActivationPendingKey(teamId), String(pollUntil));
    updateSnapshot(teamId, pollUntil);
  }, [teamId]);

  return {
    clear,
    isPending: snapshot.isPending,
    pollPace: snapshot.pollPace,
    start,
    timedOut: snapshot.pollPace === "slow",
  };
}

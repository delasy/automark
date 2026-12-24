"use client";

import { useSyncExternalStore } from "react";

export interface UseUrlHash {
  hash: string;
  replaceHash: (next: string) => void;
}

type Listener = () => void;

const listeners = new Set<Listener>();

function subscribe(listener: Listener): () => void {
  const subscription = new AbortController();
  const { signal } = subscription;
  const notifyAfterCommit = () => queueMicrotask(listener);

  listeners.add(listener);
  window.addEventListener("hashchange", listener, { signal });

  if ("navigation" in window) {
    window.navigation.addEventListener("currententrychange", notifyAfterCommit, { signal });
  }

  return () => {
    listeners.delete(listener);
    subscription.abort();
  };
}

function getSnapshot(): string {
  return window.location.hash.slice(1);
}

function getServerSnapshot(): string {
  return "";
}

function replaceHash(next: string): void {
  window.history.replaceState(null, "", `#${next}`);
  listeners.forEach((listener) => listener());
}

export function useUrlHash(): UseUrlHash {
  return {
    hash: useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot),
    replaceHash,
  };
}

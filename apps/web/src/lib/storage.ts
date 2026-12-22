import { reportError } from "./error-reporting";
import type { StorageKey } from "./storage-keys";

export function safeGetItem(key: StorageKey): string | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    return window.localStorage.getItem(key);
  } catch (err) {
    reportError(err, { extra: { stage: "localStorage-get", key } });
    return null;
  }
}

export function safeSetItem(key: StorageKey, value: string): void {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(key, value);
  } catch (err) {
    reportError(err, { extra: { stage: "localStorage-set", key } });
  }
}

export function safeRemoveItem(key: StorageKey): void {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.removeItem(key);
  } catch (err) {
    reportError(err, { extra: { stage: "localStorage-remove", key } });
  }
}

export function safeSessionGetItem(key: StorageKey): string | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    return window.sessionStorage.getItem(key);
  } catch (err) {
    reportError(err, { extra: { stage: "sessionStorage-get", key } });
    return null;
  }
}

export function safeSessionSetItem(key: StorageKey, value: string): void {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.sessionStorage.setItem(key, value);
  } catch (err) {
    reportError(err, { extra: { stage: "sessionStorage-set", key } });
  }
}

export function safeSessionRemoveItem(key: StorageKey): void {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.sessionStorage.removeItem(key);
  } catch (err) {
    reportError(err, { extra: { stage: "sessionStorage-remove", key } });
  }
}

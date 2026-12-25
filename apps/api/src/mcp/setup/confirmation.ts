import { derivedUuid } from "../../lib/idempotency.js";

type ConfirmedAction = "customer" | "preview" | "product";

export function confirmationOf(action: ConfirmedAction, shown: Record<string, unknown>): string {
  return derivedUuid(`setup:${action}`, JSON.stringify(shown));
}

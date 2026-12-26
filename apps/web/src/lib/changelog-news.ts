import type { ChangelogCard } from "@huglead/shared/changelog";

const DATE_LENGTH = "2026-01-01".length;

export function isChangedAfter({ date }: Pick<ChangelogCard, "date">, signedUpAt: Date): boolean {
  return date > signedUpAt.toISOString().slice(0, DATE_LENGTH);
}

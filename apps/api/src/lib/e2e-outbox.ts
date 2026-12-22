import type { E2eEmail } from "@automark/shared/dtos";

const E2E_OUTBOX_CAPACITY = 500;

const outbox: E2eEmail[] = [];

export type E2eEmailRecord = Omit<E2eEmail, "sentAt">;

export function recordE2eEmail(record: E2eEmailRecord): void {
  outbox.unshift({ ...record, sentAt: new Date().toISOString() });

  if (outbox.length > E2E_OUTBOX_CAPACITY) {
    outbox.length = E2E_OUTBOX_CAPACITY;
  }
}

export function listE2eEmails(to: string): E2eEmail[] {
  const recipient = to.toLowerCase();

  return outbox.filter((email) => email.to.toLowerCase() === recipient);
}

import { repositories, type SignalSource, type UsageProvider } from "@huglead/db";
import { httpStatus, time } from "@huglead/shared/constants";
import { env } from "../../env.js";
import { claimOnce } from "../../lib/claims.js";
import { reportMessage } from "../../lib/error-reporting.js";
import { BALANCE_RETRY_MS, isBalanceRefusal, reportEmptyBalance } from "../balance-refusal.js";
import { canonicalProfileUrl, profileHash, removePerson } from "../person.js";
import { currentUnpaidRun } from "../preview/unpaid-run.js";
import { VendorError } from "../vendor-error.js";
import type { VendorSecret } from "./registry.js";

const FAILURES_BEFORE_SUSPENSION = 3;
const SUSPENSION_MS = time.ONE_HOUR;
const PREVIEW_KEEPS_BACKUP_MS = 6 * time.ONE_HOUR;
const LINKEDIN_PERSON_PREFIX = "https://linkedin.com/in/";

const OUTAGE_STATUSES: ReadonlySet<number> = new Set([
  httpStatus.UNAUTHORIZED,
  httpStatus.PAYMENT_REQUIRED,
  httpStatus.FORBIDDEN,
  httpStatus.REQUEST_TIMEOUT,
  httpStatus.FAILED_DEPENDENCY,
]);

export interface SourceProviders {
  source: SignalSource;
  primary: UsageProvider;
  backupSecret: VendorSecret;
}

export interface SwitchedCall<T> {
  primary: () => Promise<T>;
  backup: () => Promise<T>;
  empty: T;
  isReplay?: () => boolean;
  linkedinUrl?: string;
}

function isOutage({ status }: VendorError): boolean {
  return (
    status === null ||
    status < httpStatus.BAD_REQUEST ||
    status >= httpStatus.INTERNAL_SERVER_ERROR ||
    OUTAGE_STATUSES.has(status)
  );
}

function isOptOut(err: unknown): boolean {
  return err instanceof VendorError && err.status === httpStatus.UNAVAILABLE_FOR_LEGAL_REASONS;
}

async function isSuspended(provider: UsageProvider): Promise<boolean> {
  const { failureCount = 0, suspendedUntil = null } =
    (await repositories.providerHealth.find(provider)) ?? {};
  const waitsForPaidSearch =
    currentUnpaidRun() !== undefined && failureCount < FAILURES_BEFORE_SUSPENSION;
  const keepsBackupMs = waitsForPaidSearch ? PREVIEW_KEEPS_BACKUP_MS : 0;

  return suspendedUntil !== null && suspendedUntil.getTime() + keepsBackupMs > Date.now();
}

async function reportBackupOff({ backupSecret, source }: SourceProviders): Promise<void> {
  if (await claimOnce(`engine:backup-off:${source}`, time.ONE_DAY)) {
    reportMessage("Signal source has no backup: a secret is missing", "warning", {
      extra: { source, missing: [backupSecret] },
    });
  }
}

async function suspendAfter(error: VendorError, providers: SourceProviders): Promise<void> {
  const { backupSecret, primary, source } = providers;
  const { code, status } = error;
  const isBalanceEmpty = isBalanceRefusal(error);

  if (isBalanceEmpty) {
    await reportEmptyBalance(error);
  } else if (
    !isOutage(error) ||
    (await repositories.providerHealth.recordFailure(primary)) < FAILURES_BEFORE_SUSPENSION
  ) {
    throw error;
  }

  if (env[backupSecret] === undefined) {
    await reportBackupOff(providers);
    throw error;
  }

  const now = new Date();
  const suspensionMs = isBalanceEmpty ? BALANCE_RETRY_MS : SUSPENSION_MS;
  const until = new Date(now.getTime() + suspensionMs);
  const isFirst = await repositories.providerHealth.suspend({ now, provider: primary, until });

  if (isFirst && !isBalanceEmpty) {
    reportMessage("Signal provider suspended for an hour after failures in a row", "warning", {
      extra: { source, provider: primary, code, status },
    });
  }
}

async function askProviders<T>(providers: SourceProviders, call: SwitchedCall<T>): Promise<T> {
  const { backupSecret, primary } = providers;

  if (env[backupSecret] !== undefined && (await isSuspended(primary))) {
    return call.backup();
  }

  try {
    const result = await call.primary();

    if (call.isReplay?.() !== true) {
      await repositories.providerHealth.recordSuccess(primary);
    }

    return result;
  } catch (err) {
    if (!(err instanceof VendorError)) {
      throw err;
    }

    await suspendAfter(err, providers);
  }

  return call.backup();
}

function personNamedBy(linkedinUrl: string | undefined): string | null {
  const url = linkedinUrl === undefined ? null : canonicalProfileUrl(linkedinUrl);
  return url?.startsWith(LINKEDIN_PERSON_PREFIX) ? url : null;
}

async function isRemoved(profileUrl: string): Promise<boolean> {
  const removed = await repositories.removedPerson.findExisting([profileHash(profileUrl)]);
  return removed.size > 0;
}

export async function switchProviders<T>(
  providers: SourceProviders,
  call: SwitchedCall<T>,
): Promise<T> {
  const person = personNamedBy(call.linkedinUrl);

  if (person !== null && (await isRemoved(person))) {
    return call.empty;
  }

  try {
    return await askProviders(providers, call);
  } catch (err) {
    if (!isOptOut(err)) {
      throw err;
    }
  }

  if (person !== null) {
    await removePerson(person);
  }

  return call.empty;
}

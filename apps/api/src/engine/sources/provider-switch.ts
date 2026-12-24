import { repositories, type SignalSource, type UsageProvider } from "@huglead/db";
import { httpStatus, time } from "@huglead/shared/constants";
import { env } from "../../env.js";
import { claimOnce } from "../../lib/claims.js";
import { reportMessage } from "../../lib/error-reporting.js";
import { canonicalProfileUrl, profileHash, removePerson } from "../person.js";
import { VendorError } from "../vendor-error.js";
import type { VendorSecret } from "./registry.js";

const FAILURES_BEFORE_SUSPENSION = 3;
const SUSPENSION_MS = time.ONE_HOUR;
const LINKEDIN_PERSON_PREFIX = "https://linkedin.com/in/";

const EMPTY_BALANCE_CODES: ReadonlySet<string | null> = new Set([
  "insufficient_balance",
  "funds_required",
  "member_spend_cap_reached",
  "platform_daily_cap_reached",
]);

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
  const until = (await repositories.providerHealth.find(provider))?.suspendedUntil ?? null;
  return until !== null && until > new Date();
}

async function reportEmptyBalance(
  { primary, source }: SourceProviders,
  { code }: VendorError,
): Promise<void> {
  if (await claimOnce(`engine:empty-balance:${primary}`, time.ONE_DAY)) {
    reportMessage("Signal provider has an empty balance", "warning", {
      extra: { source, provider: primary, code },
    });
  }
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
  const isBalanceEmpty = EMPTY_BALANCE_CODES.has(code);

  if (isBalanceEmpty) {
    await reportEmptyBalance(providers, error);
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
  const until = new Date(now.getTime() + SUSPENSION_MS);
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

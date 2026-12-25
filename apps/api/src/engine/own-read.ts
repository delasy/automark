import { repositories, type SignalQuery, type UsageProvider } from "@huglead/db";
import { httpStatus } from "@huglead/shared/constants";
import { randomUUID } from "node:crypto";
import { engineConstants } from "./constants.js";
import { isSameSearch } from "./fingerprint.js";
import { hasUsableKey, reportMissingKey } from "./missing-key.js";
import { ownSearches, type OwnSpec } from "./profile/own-searches.js";
import { reportFailure } from "./report-failure.js";
import { reservedTreg } from "./reserved-treg.js";
import type { VendorSecret } from "./sources/registry.js";
import type { ProviderUsageInput, RecordUsage } from "./usage.js";
import { VendorError } from "./vendor-error.js";
import { COST_MICROS_PER_USD, type TregClient } from "./vendors/treg.js";

export interface OwnQuery<Spec extends OwnSpec = OwnSpec> extends SignalQuery {
  spec: Spec;
}

interface OwnReadInput {
  maxCostMicros: number;
  provider: UsageProvider;
  secret: VendorSecret;
}

class OwnReadRefusedError extends Error {}

const { monthlyMaxMicros, operation } = engineConstants.ownAccounts.reads;

export async function hasKey(secret: VendorSecret): Promise<boolean> {
  if (hasUsableKey(secret)) {
    return true;
  }

  await reportMissingKey(secret);
  return false;
}

async function requireKey(secret: VendorSecret): Promise<void> {
  if (!(await hasKey(secret))) {
    throw new OwnReadRefusedError(`${secret} is not set`);
  }
}

function ceilingError(): OwnReadRefusedError {
  return new OwnReadRefusedError(`${operation} reached its monthly ceiling`);
}

export async function isAccountConfirmed(query: OwnQuery): Promise<boolean> {
  const product = await repositories.product.findById(query.spec.productId);

  return (
    product?.status === "ready" &&
    ownSearches(product).some((search) => isSameSearch(search, query))
  );
}

export function ownTreg(query: OwnQuery): TregClient {
  const { id: queryId, nextRunAt, spec } = query;
  let isReplay = false;

  return {
    isReplay: () => isReplay,
    request: async (request) => {
      const { endpoint, item, maxCostUsd } = request;
      await requireKey("TREG_TOKEN");
      const treg = await reservedTreg({
        attempt: query,
        calls: 1,
        maxCostMicros: Math.round(maxCostUsd * COST_MICROS_PER_USD),
        monthlyMaxMicros,
        operation,
        productId: spec.productId,
        queryId,
        reservation: `own:${queryId}:${String(nextRunAt.getTime())}:${endpoint}:${String(item)}`,
      });

      if (treg === null) {
        throw ceilingError();
      }

      const answer = await treg.request(request);
      isReplay = treg.isReplay();
      return answer;
    },
  };
}

export async function ownRead<T>(
  { id: queryId, spec }: OwnQuery,
  { maxCostMicros, provider, secret }: OwnReadInput,
  read: (recordUsage: RecordUsage) => Promise<T>,
): Promise<T> {
  await requireKey(secret);
  const id = `own:${queryId}:${randomUUID()}`;
  const now = new Date();
  const isReserved = await repositories.providerUsage.reserveOrganizationCost({
    capMicros: monthlyMaxMicros,
    id,
    maxCostMicros,
    now,
    operation,
    productId: spec.productId,
    provider,
    queryId,
    since: new Date(now.getTime() - engineConstants.budgetWindowMs),
  });

  if (!isReserved) {
    throw ceilingError();
  }

  let cost: Pick<ProviderUsageInput, "costMicros" | "units"> | null = { costMicros: 0, units: 0 };

  try {
    return await read(async ({ costMicros, units }) => {
      cost = { costMicros, units };
    });
  } catch (err) {
    if (err instanceof VendorError && err.code === "unreachable") {
      cost = null;
    }

    throw err;
  } finally {
    await reportFailure("own_read_cost", async () => {
      if (cost !== null) {
        await repositories.providerUsage.settleCost(id, cost);
      }
    });
  }
}

export async function noneIfOptedOut<T>(read: () => Promise<T[]>): Promise<T[]> {
  try {
    return await read();
  } catch (err) {
    if (err instanceof VendorError && err.status === httpStatus.UNAVAILABLE_FOR_LEGAL_REASONS) {
      return [];
    }

    throw err;
  }
}

export async function unlessRefused<T>(read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch (err) {
    if (err instanceof OwnReadRefusedError) {
      return null;
    }

    throw err;
  }
}

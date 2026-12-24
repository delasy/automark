import { repositories, type UsageProvider } from "@huglead/db";
import { reportError } from "../lib/error-reporting.js";

export interface ProviderUsageInput {
  provider: UsageProvider;
  operation: string;
  units: number;
  costMicros: number;
}

export type RecordUsage = (usage: ProviderUsageInput) => Promise<void>;

export interface UsageContext {
  productId?: string;
  queryId?: string;
}

export interface UsageCollector {
  record: RecordUsage;
  total: () => ProviderUsageInput;
}

export function usageRecorder({ productId, queryId }: UsageContext): RecordUsage {
  return async ({ provider, operation, units, costMicros }) => {
    if (units === 0 && costMicros === 0) {
      return;
    }

    const row = { provider, operation, units, costMicros, productId, queryId };

    try {
      await repositories.providerUsage.create(row);
    } catch (err) {
      reportError(err, { extra: { phase: "provider_usage", ...row } });
    }
  };
}

export function collectUsage(provider: UsageProvider, operation: string): UsageCollector {
  const sum = { units: 0, costMicros: 0 };

  return {
    record: async ({ units, costMicros }) => {
      sum.units += units;
      sum.costMicros += costMicros;
    },
    total: () => ({ provider, operation, ...sum }),
  };
}

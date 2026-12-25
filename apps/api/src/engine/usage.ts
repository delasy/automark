import { repositories, type UsageProvider } from "@huglead/db";
import { reportError } from "../lib/error-reporting.js";

export interface ProviderUsageInput {
  provider: UsageProvider;
  operation: string;
  units: number;
  costMicros: number;
  reservation?: string;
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
  return async ({ provider, operation, units, costMicros, reservation }) => {
    const row = { provider, operation, units, costMicros, productId, queryId };

    try {
      if (reservation !== undefined) {
        await repositories.providerUsage.settleCost(reservation, { costMicros, units });
      } else if (units !== 0 || costMicros !== 0) {
        await repositories.providerUsage.create(row);
      }
    } catch (err) {
      reportError(err, { extra: { phase: "provider_usage", ...row } });
    }
  };
}

export function collectUsage(provider: UsageProvider, operation: string): UsageCollector {
  const sum = { units: 0, costMicros: 0 };
  const settle = usageRecorder({});

  return {
    record: async (usage) => {
      const { costMicros, reservation, units } = usage;

      if (reservation !== undefined) {
        await settle(usage);
        return;
      }

      sum.units += units;
      sum.costMicros += costMicros;
    },
    total: () => ({ provider, operation, ...sum }),
  };
}

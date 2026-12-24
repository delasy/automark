import { SignalSource } from "@huglead/db";
import { env } from "../../env.js";
import type { SignalSourceModule } from "./adapter.js";

export type VendorSecret =
  | "APIFY_TOKEN"
  | "CONTEXT_DEV_API_KEY"
  | "OPENROUTER_API_KEY"
  | "SOCIALDATA_API_KEY"
  | "TREG_TOKEN"
  | "WEBHOOK_SECRET";

export interface SignalSourceEntry {
  secrets: readonly VendorSecret[];
  load: () => Promise<SignalSourceModule>;
}

export type SignalSourceEntries = Partial<Record<SignalSource, SignalSourceEntry>>;

export interface SourceSecrets {
  source: SignalSource;
  missing: VendorSecret[];
}

export interface SignalSources {
  enabled(): SignalSource[];
  off(): SourceSecrets[];
  load(source: SignalSource): Promise<SignalSourceModule | null>;
}

function missingSecrets({ secrets }: SignalSourceEntry): VendorSecret[] {
  return secrets.filter((secret) => env[secret] === undefined);
}

export function createSignalSources(entries: SignalSourceEntries): SignalSources {
  const registered = (): SourceSecrets[] =>
    Object.values(SignalSource).flatMap((source) => {
      const entry = entries[source];
      return entry === undefined ? [] : [{ source, missing: missingSecrets(entry) }];
    });

  return {
    enabled: () =>
      registered().flatMap(({ source, missing }) => (missing.length === 0 ? [source] : [])),
    off: () => registered().filter(({ missing }) => missing.length > 0),
    load: async (source) => {
      const entry = entries[source];
      return entry === undefined || missingSecrets(entry).length > 0 ? null : entry.load();
    },
  };
}

export const signalSourceEntries: SignalSourceEntries = {
  linkedin: { secrets: ["TREG_TOKEN"], load: async () => import("./linkedin.js") },
  x: { secrets: ["SOCIALDATA_API_KEY"], load: async () => import("./x.js") },
};

export const signalSources: SignalSources = createSignalSources(signalSourceEntries);

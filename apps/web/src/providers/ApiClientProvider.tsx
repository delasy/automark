"use client";

import { createClient, type RpcClient, type RpcFetch } from "@automark/rpc";
import { isBrowserFetchFailure } from "@automark/shared/utils";
import { createContext, use, useMemo, type ReactNode } from "react";
import { clientEnv } from "../env/client";
import { reportConnectionSuspect } from "../lib/connection-monitor";

const ApiClientContext = createContext<RpcClient | null>(null);

const reportingFetch: RpcFetch = async (input, init) => {
  try {
    return await fetch(input, init);
  } catch (err) {
    if (isBrowserFetchFailure(err) && init?.signal?.aborted !== true) {
      reportConnectionSuspect();
    }

    throw err;
  }
};

interface ApiClientProviderProps {
  children: ReactNode;
  fetch?: RpcFetch;
}

export function ApiClientProvider({
  children,
  fetch: clientFetch = reportingFetch,
}: Readonly<ApiClientProviderProps>) {
  const client = useMemo(
    () => createClient(clientEnv.NEXT_PUBLIC_API_URL, { fetch: clientFetch }),
    [clientFetch],
  );
  return <ApiClientContext.Provider value={client}>{children}</ApiClientContext.Provider>;
}

export function useApiClient(): RpcClient {
  const ctx = use(ApiClientContext);

  if (!ctx) {
    throw new Error("useApiClient must be used inside <ApiClientProvider>");
  }

  return ctx;
}

"use client";

import { time } from "@automark/shared/constants";
import { QueryClient, environmentManager } from "@tanstack/react-query";

function makeClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: time.ONE_MINUTE,
        refetchOnWindowFocus: false,
      },
      mutations: {
        networkMode: "always",
      },
    },
  });
}

let browserClient: QueryClient | undefined;

export function getQueryClient(): QueryClient {
  if (environmentManager.isServer()) {
    return makeClient();
  }

  if (!browserClient) {
    browserClient = makeClient();
  }

  return browserClient;
}

"use client";

import {
  CREDENTIAL_PROVIDER_ID,
  GOOGLE_PROVIDER_ID,
  queryKeys,
  time,
} from "@automark/shared/constants";
import { useQuery } from "@tanstack/react-query";
import { listAccounts } from "../lib/auth-client";

interface ConnectedAccount {
  providerId: string;
}

export interface ConnectedAccountsState {
  googleConnected: boolean;
  hasPassword: boolean;
}

function toState(accounts: readonly ConnectedAccount[]): ConnectedAccountsState {
  return {
    googleConnected: accounts.some((account) => account.providerId === GOOGLE_PROVIDER_ID),
    hasPassword: accounts.some((account) => account.providerId === CREDENTIAL_PROVIDER_ID),
  };
}

export function useConnectedAccounts() {
  return useQuery<ConnectedAccountsState>({
    queryFn: async () => {
      const { data, error } = await listAccounts();

      if (error) {
        throw new Error(error.message ?? "Couldn't load connected accounts");
      }

      return toState(data ?? []);
    },
    queryKey: queryKeys.connectedAccounts(),
    staleTime: time.TEN_SECONDS,
  });
}

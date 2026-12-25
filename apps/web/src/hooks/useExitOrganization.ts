"use client";

import { queryKeys, routes } from "@huglead/shared/constants";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useCallback, useEffect } from "react";
import { updateCachedOrganizationList } from "./useOrganizations";
import { useSession } from "./useSession";

function usePruneOrganizationOnUnmount(
  queryClient: QueryClient,
  userId: string | null,
  organizationId: string,
  pruneOnUnmount: boolean,
): void {
  useEffect(() => {
    if (!pruneOnUnmount || userId === null) {
      return undefined;
    }

    return () => {
      updateCachedOrganizationList(queryClient, userId, (list) => ({
        lastOrganizationId:
          list.lastOrganizationId === organizationId ? null : list.lastOrganizationId,
        organizations: list.organizations.filter(
          (organization) => organization.id !== organizationId,
        ),
      }));
      void queryClient.invalidateQueries({ queryKey: queryKeys.organizations(userId) });
    };
  }, [pruneOnUnmount, queryClient, organizationId, userId]);
}

interface UseExitOrganizationOptions {
  pruneOnUnmount: boolean;
}

export function useExitOrganization(
  organizationId: string,
  { pruneOnUnmount }: Readonly<UseExitOrganizationOptions>,
): () => void {
  const router = useRouter();
  const session = useSession();
  const queryClient = useQueryClient();
  const userId = session.data?.user.id ?? null;

  usePruneOrganizationOnUnmount(queryClient, userId, organizationId, pruneOnUnmount);

  return useCallback(() => router.replace(routes.dashboard), [router]);
}

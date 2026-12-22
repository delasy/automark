"use client";

import { routes } from "@automark/shared/constants";
import { isAnalyticsFunnelPath, withReturnPath } from "@automark/shared/utils";
import { redirect, RedirectType, usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useClearClientSession } from "../hooks/useClearClientSession";
import { useSession } from "../hooks/useSession";
import { SessionViewerContext, useAuthSessionViewer } from "../hooks/useSessionUser";
import { usePublishVisitorSession } from "../hooks/useVisitorSession";
import {
  claimAnalyticsSessionSync,
  identifyAnalyticsUser,
  resetAnalyticsUser,
  syncAnalyticsSessionUser,
} from "../lib/analytics";
import { currentPagePath } from "../lib/current-page-path";
import { setErrorUser } from "../lib/error-reporting";

interface ClientSessionGuardProps {
  children: ReactNode;
}

type SessionRecheck = "idle" | "inFlight" | "requested";

export function ClientSessionGuard({ children }: Readonly<ClientSessionGuardProps>) {
  const router = useRouter();
  const isFunnelPage = isAnalyticsFunnelPath(usePathname());
  const session = useSession();
  const clearClientSession = useClearClientSession();
  const user = session.data?.user ?? null;
  const userId = user?.id ?? null;
  const email = user?.email ?? null;
  const name = user?.name ?? null;
  const isResolved = !session.isPending;
  const isSettled = isResolved && !session.isRefetching;
  const isSessionAnswered = session.error === null;

  const refetchSession = session.refetch;
  const [isNullSessionConfirmed, setNullSessionConfirmed] = useState(false);
  const [isSignedOutHere, setSignedOutHere] = useState(false);
  const markSignedOutHere = useCallback(() => setSignedOutHere(true), []);
  const viewer = useAuthSessionViewer(user, markSignedOutHere);
  const previousUserIdRef = useRef<string | null | undefined>(undefined);
  const recheckRef = useRef<SessionRecheck>("idle");

  useEffect(() => {
    if (userId !== null) {
      recheckRef.current = "idle";
      return;
    }

    if (!isSettled) {
      if (recheckRef.current === "requested") {
        recheckRef.current = "inFlight";
      }

      return;
    }

    if (recheckRef.current === "idle") {
      recheckRef.current = "requested";
      void refetchSession();
      return;
    }

    if (recheckRef.current !== "inFlight" || !isSessionAnswered) {
      return;
    }

    setNullSessionConfirmed(true);
  }, [isSessionAnswered, isSettled, refetchSession, userId]);

  useEffect(() => {
    if (!isResolved) {
      return;
    }

    const previousUserId = previousUserIdRef.current;
    previousUserIdRef.current = userId;

    if (previousUserId === undefined || previousUserId === userId) {
      return;
    }

    if (previousUserId !== null) {
      resetAnalyticsUser();
    }

    clearClientSession({ refetchActive: true });

    if (userId !== null) {
      router.refresh();
    }
  }, [clearClientSession, isResolved, router, userId]);

  useEffect(() => {
    if (!isResolved) {
      return;
    }

    setErrorUser(userId);
  }, [isResolved, userId]);

  usePublishVisitorSession(userId, isSettled && isSessionAnswered);

  useEffect(() => claimAnalyticsSessionSync(), []);

  useEffect(() => {
    if (isSettled && isSessionAnswered && isFunnelPage) {
      syncAnalyticsSessionUser(userId);
    }
  }, [isFunnelPage, isSessionAnswered, isSettled, userId]);

  useEffect(() => {
    if (
      isSettled &&
      isSessionAnswered &&
      isFunnelPage &&
      userId !== null &&
      email !== null &&
      name !== null
    ) {
      identifyAnalyticsUser({ email, id: userId, name });
    }
  }, [email, isFunnelPage, isSessionAnswered, isSettled, name, userId]);

  if (isNullSessionConfirmed && userId === null) {
    redirect(
      isSignedOutHere ? routes.login : withReturnPath(routes.login, currentPagePath()),
      RedirectType.push,
    );
  }

  return <SessionViewerContext value={viewer}>{children}</SessionViewerContext>;
}

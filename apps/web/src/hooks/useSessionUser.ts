"use client";

import { createContext, use, useCallback, useMemo } from "react";
import { signOut } from "../lib/auth-client";
import { useClearClientSession } from "./useClearClientSession";
import type { useSession } from "./useSession";

export interface SessionUser {
  email: string;
  id: string;
  image: string | null;
  name: string;
}

export interface SessionViewer {
  signOut: () => Promise<void>;
  user: SessionUser | null;
}

type AuthSessionUser = Pick<
  NonNullable<ReturnType<typeof useSession>["data"]>["user"],
  "email" | "id" | "image" | "name"
>;

export const SessionViewerContext = createContext<SessionViewer | null>(null);

export function useAuthSessionViewer(
  user: AuthSessionUser | null,
  markSignedOutHere: () => void,
): SessionViewer {
  const clearClientSession = useClearClientSession();

  const signOutHere = useCallback(async () => {
    markSignedOutHere();
    await signOut();
    clearClientSession();
  }, [clearClientSession, markSignedOutHere]);

  return useMemo(
    () => ({
      signOut: signOutHere,
      user:
        user === null
          ? null
          : { email: user.email, id: user.id, image: user.image ?? null, name: user.name },
    }),
    [signOutHere, user],
  );
}

export function useSessionViewer(): SessionViewer {
  const viewer = use(SessionViewerContext);

  if (viewer === null) {
    throw new Error("useSessionViewer must be used inside <ClientSessionGuard>");
  }

  return viewer;
}

export function useSessionUser(): SessionUser | null {
  return useSessionViewer().user;
}

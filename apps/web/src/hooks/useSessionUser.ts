"use client";

import { createContext, use, useCallback, useMemo } from "react";
import { toast } from "sonner";
import { ApiError } from "../lib/api-response";
import { signOut } from "../lib/auth-client";
import { useClearClientSession } from "./useClearClientSession";
import type { useSession } from "./useSession";

export interface SessionUser {
  createdAt: Date;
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
  "createdAt" | "email" | "id" | "image" | "name"
>;

export const SessionViewerContext = createContext<SessionViewer | null>(null);

export function useAuthSessionViewer(
  user: AuthSessionUser | null,
  setSignedOutHere: (isSignedOutHere: boolean) => void,
): SessionViewer {
  const clearClientSession = useClearClientSession();

  const signOutHere = useCallback(async () => {
    setSignedOutHere(true);

    try {
      const { error } = await signOut();

      if (error !== null) {
        throw new ApiError("Couldn't log out", error.status);
      }
    } catch (err) {
      setSignedOutHere(false);
      toast.error("Couldn't log out, try again.");
      throw err;
    }

    clearClientSession();
  }, [clearClientSession, setSignedOutHere]);

  return useMemo(
    () => ({
      signOut: signOutHere,
      user:
        user === null
          ? null
          : {
              createdAt: user.createdAt,
              email: user.email,
              id: user.id,
              image: user.image ?? null,
              name: user.name,
            },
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

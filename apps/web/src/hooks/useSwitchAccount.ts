"use client";

import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiError } from "../lib/api-response";
import { signOut } from "../lib/auth-client";
import { reportError } from "../lib/error-reporting";
import { useAfterPageRestore } from "./useAfterPageRestore";

interface UseSwitchAccountResult {
  isSwitching: boolean;
  switchAccount: () => void;
}

export function useSwitchAccount(loginHref: string): UseSwitchAccountResult {
  const { isPending, isSuccess, mutate, reset } = useMutation<void, Error>({
    mutationFn: async () => {
      const { error } = await signOut();

      if (error !== null) {
        throw new ApiError("Couldn't sign out to switch account", error.status);
      }
    },
    onError: (error) => {
      reportError(error, { extra: { stage: "switch-account" } });
      toast.error("Couldn't switch account. Try again.");
    },
    onSuccess: () => {
      window.location.assign(loginHref);
    },
  });

  useAfterPageRestore(reset);

  return { isSwitching: isPending || isSuccess, switchAccount: mutate };
}

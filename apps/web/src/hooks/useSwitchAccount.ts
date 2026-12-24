"use client";

import { routes } from "@huglead/shared/constants";
import { withReturnPath } from "@huglead/shared/utils";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiError } from "../lib/api-response";
import { signOut } from "../lib/auth-client";
import { reportError } from "../lib/error-reporting";

interface UseSwitchAccountResult {
  isSwitching: boolean;
  switchAccount: () => void;
}

export function useSwitchAccount(returnPath: string): UseSwitchAccountResult {
  const { isPending, isSuccess, mutate } = useMutation<void, Error>({
    mutationFn: async () => {
      const { error } = await signOut();

      if (error !== null) {
        throw new ApiError("Couldn't sign out to switch account", error.status);
      }
    },
    onError: (error) => {
      reportError(error, { extra: { stage: "oauth-switch-account" } });
      toast.error("Couldn't switch account. Try again.");
    },
    onSuccess: () => {
      window.location.assign(withReturnPath(routes.login, returnPath));
    },
  });

  return { isSwitching: isPending || isSuccess, switchAccount: mutate };
}

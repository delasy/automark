"use client";

import type { LoginMethod } from "@automark/shared/dtos";
import type { LoginMethodBody } from "@automark/shared/validators";
import { useMutation } from "@tanstack/react-query";
import { unwrapJson } from "../lib/api-response";
import { useApiClient } from "../providers/ApiClientProvider";

interface LoginMethodInput {
  email: string;
  returnPath: string | null;
}

function loginMethodBody({ email, returnPath }: LoginMethodInput): LoginMethodBody {
  return returnPath === null ? { email } : { email, returnPath };
}

export function useLoginMethod() {
  const apiClient = useApiClient();

  return useMutation<LoginMethod, Error, LoginMethodInput>({
    mutationFn: async (input) => {
      const json = loginMethodBody(input);
      const body = await unwrapJson(
        () => apiClient.api["login-method"].$post({ json }),
        "Couldn't check your account, try again.",
      );

      return body.data.method;
    },
  });
}

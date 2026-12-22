"use client";

import { authQueryParams } from "@automark/shared/constants";
import { postSignInPath, safeReturnPath } from "@automark/shared/utils";
import { useSearchParams } from "next/navigation";

interface AuthRedirect {
  prefillEmail: string | null;
  redirectTo: string;
  returnPath: string | null;
}

export function useAuthRedirect(): AuthRedirect {
  const searchParams = useSearchParams();
  const email = searchParams.get("email");
  const returnPath = safeReturnPath(searchParams.get(authQueryParams.RETURN_PATH));

  return {
    prefillEmail: email !== null && email.length > 0 ? email : null,
    redirectTo: postSignInPath(returnPath),
    returnPath,
  };
}

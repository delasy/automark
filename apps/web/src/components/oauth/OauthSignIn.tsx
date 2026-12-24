"use client";

import { useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { authorizeUrl } from "../../lib/oauth-request";
import { OauthConsentSkeleton } from "./OauthConsentSkeleton";
import { OauthRequestIncomplete } from "./OauthRequestIncomplete";

export function OauthSignIn() {
  const target = authorizeUrl(useSearchParams());

  useEffect(() => {
    if (target !== null) {
      window.location.replace(target);
    }
  }, [target]);

  return target === null ? <OauthRequestIncomplete /> : <OauthConsentSkeleton />;
}

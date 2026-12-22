"use client";

import { useAuthRedirect } from "../../hooks/useAuthRedirect";
import { LoginLinkSentLinks } from "./LoginLinkSentLinks";

export function LoginLinkSentSearchLinks() {
  const { returnPath } = useAuthRedirect();

  return <LoginLinkSentLinks returnPath={returnPath} />;
}

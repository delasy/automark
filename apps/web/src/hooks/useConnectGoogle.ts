"use client";

import { GOOGLE_PROVIDER_ID, routes } from "@huglead/shared/constants";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { getReadableMessage } from "../lib/api-response";
import { linkSocial } from "../lib/auth-client";

interface UseConnectGoogleResult {
  connect: () => Promise<void>;
  isConnecting: boolean;
}

export function useConnectGoogle(): UseConnectGoogleResult {
  const [isConnecting, setConnecting] = useState(false);

  const connect = useCallback(async () => {
    setConnecting(true);
    const origin = window.location.origin;

    const { error } = await linkSocial({
      provider: GOOGLE_PROVIDER_ID,
      callbackURL: `${origin}${routes.account}`,
      errorCallbackURL: `${origin}${routes.account}`,
    });

    if (error) {
      setConnecting(false);
      toast.error(getReadableMessage(error.message, "Couldn't connect Google, try again."));
    }
  }, []);

  return { connect, isConnecting };
}

"use client";

import { GOOGLE_PROVIDER_ID, routes } from "@huglead/shared/constants";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { getReadableMessage } from "../lib/api-response";
import { linkSocial } from "../lib/auth-client";
import { useAfterPageRestore } from "./useAfterPageRestore";

const CONNECT_ERROR_FALLBACK = "Couldn't connect Google, try again.";

interface UseConnectGoogleResult {
  connect: () => Promise<void>;
  isConnecting: boolean;
}

export function useConnectGoogle(): UseConnectGoogleResult {
  const [isConnecting, setConnecting] = useState(false);

  useAfterPageRestore(useCallback(() => setConnecting(false), []));

  const connect = useCallback(async () => {
    setConnecting(true);
    const origin = window.location.origin;

    try {
      const { error } = await linkSocial({
        provider: GOOGLE_PROVIDER_ID,
        callbackURL: `${origin}${routes.account}`,
        errorCallbackURL: `${origin}${routes.account}`,
      });

      if (error) {
        setConnecting(false);
        toast.error(getReadableMessage(error.message, CONNECT_ERROR_FALLBACK));
      }
    } catch (err) {
      setConnecting(false);
      toast.error(CONNECT_ERROR_FALLBACK);
      throw err;
    }
  }, []);

  return { connect, isConnecting };
}

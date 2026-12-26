"use client";

import { GOOGLE_PROVIDER_ID } from "@huglead/shared/constants";
import { withReturnPath } from "@huglead/shared/utils";
import { Button, GoogleLogo } from "@huglead/ui";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { useAfterPageRestore } from "../../hooks/useAfterPageRestore";
import { useAuthRedirect } from "../../hooks/useAuthRedirect";
import { getReadableMessage } from "../../lib/api-response";
import { signIn } from "../../lib/auth-client";

const GOOGLE_ERROR_FALLBACK = "Couldn't continue with Google, try again.";

interface GoogleAuthButtonProps {
  errorCallbackPath: string;
  label: string;
  onStart?: () => void;
  requestSignUp?: boolean;
}

export function GoogleAuthButton({
  errorCallbackPath,
  label,
  onStart,
  requestSignUp = false,
}: Readonly<GoogleAuthButtonProps>) {
  const { redirectTo, returnPath } = useAuthRedirect();
  const [isRedirecting, setRedirecting] = useState(false);

  useAfterPageRestore(useCallback(() => setRedirecting(false), []));

  const handleClick = useCallback(async () => {
    setRedirecting(true);
    onStart?.();

    const origin = window.location.origin;

    try {
      const { error } = await signIn.social({
        callbackURL: `${origin}${redirectTo}`,
        errorCallbackURL: `${origin}${withReturnPath(errorCallbackPath, returnPath)}`,
        provider: GOOGLE_PROVIDER_ID,
        requestSignUp,
      });

      if (error) {
        setRedirecting(false);
        toast.error(getReadableMessage(error.message, GOOGLE_ERROR_FALLBACK));
      }
    } catch (err) {
      setRedirecting(false);
      toast.error(GOOGLE_ERROR_FALLBACK);
      throw err;
    }
  }, [errorCallbackPath, onStart, redirectTo, requestSignUp, returnPath]);

  return (
    <Button
      className="w-full"
      color="neutral"
      disabled={isRedirecting}
      onClick={handleClick}
      size="lg"
      variant="outline"
    >
      <GoogleLogo className="size-4.25 text-fg-soft" />
      {label}
    </Button>
  );
}

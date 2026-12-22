"use client";

import { GOOGLE_PROVIDER_ID } from "@automark/shared/constants";
import { withReturnPath } from "@automark/shared/utils";
import { Button, GoogleLogo } from "@automark/ui";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { useAuthRedirect } from "../../hooks/useAuthRedirect";
import { signIn } from "../../lib/auth-client";

const GOOGLE_ERROR_FALLBACK = "couldn't continue with Google, try again.";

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

  const handleClick = useCallback(async () => {
    setRedirecting(true);
    onStart?.();

    const origin = window.location.origin;

    const { error } = await signIn.social({
      callbackURL: `${origin}${redirectTo}`,
      errorCallbackURL: `${origin}${withReturnPath(errorCallbackPath, returnPath)}`,
      provider: GOOGLE_PROVIDER_ID,
      requestSignUp,
    });

    if (error) {
      setRedirecting(false);
      toast.error(error.message ?? GOOGLE_ERROR_FALLBACK);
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
      <GoogleLogo className="size-4" />
      {label}
    </Button>
  );
}

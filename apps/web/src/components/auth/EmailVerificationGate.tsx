"use client";

import { analyticsEvents, routes } from "@automark/shared/constants";
import { Button, Link, Text } from "@automark/ui";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useResendVerification, type ResendStatus } from "../../hooks/useResendVerification";
import { useSession } from "../../hooks/useSession";
import { useSessionViewer } from "../../hooks/useSessionUser";
import { captureAnalyticsEvent } from "../../lib/analytics";
import { FRESH_SESSION } from "../../lib/auth-client";
import { LogoLockup } from "../LogoLockup";
import { AppBootSkeleton } from "../layouts/AppBootSkeleton";
import { AuthBadgeIcon } from "./AuthBadgeIcon";
import { AuthHeading } from "./AuthHeading";

interface EmailVerificationGateProps {
  children: ReactNode;
}

const RESEND_LABEL_BY_STATUS: Record<ResendStatus, string> = {
  error: "couldn't resend, try again",
  idle: "resend verification email",
  sending: "sending…",
  sent: "verification email sent",
};

export function EmailVerificationGate({ children }: Readonly<EmailVerificationGateProps>) {
  const session = useSession();
  const user = session.data?.user;

  if (user === undefined) {
    return <AppBootSkeleton />;
  }

  if (user.emailVerified) {
    return <>{children}</>;
  }

  return <VerificationBlock email={user.email} />;
}

function VerificationBlock({ email }: Readonly<{ email: string }>) {
  const { signOut } = useSessionViewer();
  const { refetch: refetchSession } = useSession();
  const [isSigningOut, setSigningOut] = useState(false);
  const { cooldown, resend, status } = useResendVerification({ email });

  useEffect(() => {
    captureAnalyticsEvent(analyticsEvents.emailVerificationViewed, {});
  }, []);

  useEffect(() => {
    const readFreshSession = () => {
      void refetchSession(FRESH_SESSION);
    };
    const readFreshSessionWhenVisible = () => {
      if (document.visibilityState === "visible") {
        readFreshSession();
      }
    };

    readFreshSession();
    window.addEventListener("focus", readFreshSession);
    document.addEventListener("visibilitychange", readFreshSessionWhenVisible);

    return () => {
      window.removeEventListener("focus", readFreshSession);
      document.removeEventListener("visibilitychange", readFreshSessionWhenVisible);
    };
  }, [refetchSession]);

  const handleSignOut = useCallback(async () => {
    setSigningOut(true);
    await signOut();
  }, [signOut]);

  const resendLabel =
    cooldown > 0 ? `resend available in ${cooldown}s` : RESEND_LABEL_BY_STATUS[status];

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-bg px-6">
      <div className="flex w-full max-w-[400px] flex-col">
        <Link aria-label="Automark home" className="mb-8 flex items-center" href={routes.home}>
          <LogoLockup />
        </Link>

        <AuthBadgeIcon kind="mail-open" />
        <div className="mt-4">
          <AuthHeading
            subtitle={
              <>
                we sent a verification link to <span className="text-fg">{email}</span>. confirm it
                to unlock your account.
              </>
            }
            title="verify your email"
          />
        </div>

        <div className="mt-6 flex flex-col gap-2.5">
          <Button
            className="w-full"
            disabled={cooldown > 0 || status === "sending"}
            onClick={resend}
            size="lg"
          >
            {resendLabel}
          </Button>
          <Button
            className="w-full"
            color="neutral"
            disabled={isSigningOut}
            onClick={handleSignOut}
            size="lg"
            variant="outline"
          >
            {isSigningOut ? "logging out…" : "log out"}
          </Button>
        </div>

        <Text className="m-0 mt-5 text-xs text-fg-muted">
          already confirmed? refresh this page to continue.
        </Text>
      </div>
    </div>
  );
}

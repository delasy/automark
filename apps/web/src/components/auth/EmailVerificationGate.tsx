"use client";

import { analyticsEvents, routes } from "@huglead/shared/constants";
import { Button, Text } from "@huglead/ui";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useResendVerification, type ResendStatus } from "../../hooks/useResendVerification";
import { useSession } from "../../hooks/useSession";
import { useSessionViewer } from "../../hooks/useSessionUser";
import { captureAnalyticsEvent } from "../../lib/analytics";
import { FRESH_SESSION } from "../../lib/auth-client";
import { AppBootSkeleton } from "../layouts/AppBootSkeleton";
import { CardPageFrame } from "../layouts/CardPageFrame";
import { OauthConsentSkeleton } from "../oauth/OauthConsentSkeleton";
import { OnboardingBootSkeleton } from "../organizations/OnboardingBootSkeleton";
import { AuthBadgeIcon } from "./AuthBadgeIcon";
import { AuthHeading } from "./AuthHeading";
import { ResendVerificationStatus } from "./ResendVerificationStatus";

interface EmailVerificationGateProps {
  children: ReactNode;
}

const RESEND_LABEL_BY_STATUS: Record<ResendStatus, string> = {
  error: "Couldn't resend, try again",
  idle: "Resend verification email",
  sending: "Sending…",
  sent: "Verification email sent",
};

function BootSkeleton() {
  switch (usePathname()) {
    case routes.onboarding:
      return <OnboardingBootSkeleton />;
    case routes.oauthConsent:
    case routes.oauthSignIn:
      return <OauthConsentSkeleton />;
    default:
      return <AppBootSkeleton />;
  }
}

export function EmailVerificationGate({ children }: Readonly<EmailVerificationGateProps>) {
  const session = useSession();
  const user = session.data?.user;

  if (user === undefined) {
    return <BootSkeleton />;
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

    try {
      await signOut();
    } catch (err) {
      setSigningOut(false);
      throw err;
    }
  }, [signOut]);

  const resendLabel =
    status === "sent" && cooldown === 0
      ? RESEND_LABEL_BY_STATUS.idle
      : RESEND_LABEL_BY_STATUS[status];

  return (
    <CardPageFrame>
      <AuthBadgeIcon kind="mail-open" />
      <AuthHeading
        subtitle={
          <>
            We sent a verification link to <strong className="font-medium text-fg">{email}</strong>.
            Confirm it to unlock your account.
          </>
        }
        title="Verify your email"
      />

      <div className="flex flex-col gap-2.5">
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
          {isSigningOut ? "Logging out…" : "Log out"}
        </Button>
      </div>

      <Text className="mt-5 text-center text-balance text-fg-muted">
        {cooldown > 0
          ? `Resend available in ${cooldown}s`
          : "Already confirmed? Refresh this page to continue."}
      </Text>
      <ResendVerificationStatus status={status} />
    </CardPageFrame>
  );
}

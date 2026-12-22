import { routes } from "@automark/shared/constants";
import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthErrorToast } from "../../../components/auth/AuthErrorToast";
import { LoginFlow } from "../../../components/auth/LoginFlow";
import { canonicalPageMetadata } from "../../../lib/site-url";

export const metadata: Metadata = {
  title: "log in · automark",
  description: "log in to your automark account.",
  ...canonicalPageMetadata(routes.login),
};

const NOT_REGISTERED =
  "this account isn't registered. sign up first, or log in another way and connect Google in your account settings.";

const LOGIN_ERROR_MESSAGES = {
  account_not_linked: NOT_REGISTERED,
  signup_disabled: NOT_REGISTERED,
  INVALID_TOKEN: "this login link has expired or was already used. ask for a new one below.",
} as const;

const LOGIN_ERROR_FALLBACK = "couldn't sign in, try again.";

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <AuthErrorToast
        fallback={LOGIN_ERROR_FALLBACK}
        messages={LOGIN_ERROR_MESSAGES}
        redirectTo={routes.login}
      />
      <LoginFlow />
    </Suspense>
  );
}

import { routes } from "@automark/shared/constants";
import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthErrorToast } from "../../../components/auth/AuthErrorToast";
import { SignupFlow } from "../../../components/auth/SignupFlow";
import { canonicalPageMetadata } from "../../../lib/site-url";

export const metadata: Metadata = {
  title: "create your account · automark",
  description: "create your automark account and set up your first team.",
  ...canonicalPageMetadata(routes.signup),
};

const GOOGLE_ERROR_MESSAGES = {
  account_not_linked:
    "an account with this email already exists — log in and connect Google in account settings.",
} as const;

const GOOGLE_ERROR_FALLBACK = "couldn't sign up with Google, try again.";

export default function SignupPage() {
  return (
    <Suspense fallback={null}>
      <AuthErrorToast
        fallback={GOOGLE_ERROR_FALLBACK}
        messages={GOOGLE_ERROR_MESSAGES}
        redirectTo={routes.signup}
      />
      <SignupFlow />
    </Suspense>
  );
}

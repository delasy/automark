import { routes } from "@huglead/shared/constants";
import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthErrorToast } from "../../../components/auth/AuthErrorToast";
import { SignupFlow } from "../../../components/auth/SignupFlow";
import { canonicalPageMetadata } from "../../../lib/site-url";

export const metadata: Metadata = {
  title: "Create your account · Huglead",
  description: "Create your Huglead account and connect your assistant.",
  ...canonicalPageMetadata(routes.signup),
};

const GOOGLE_ERROR_MESSAGES = {
  account_not_linked:
    "An account with this email already exists. Log in and connect Google in account settings.",
} as const;

const GOOGLE_ERROR_FALLBACK = "Couldn't sign up with Google, try again.";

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

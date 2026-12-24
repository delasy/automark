import type { Metadata } from "next";
import { Suspense } from "react";
import { AppBootSkeleton } from "../../../../components/layouts/AppBootSkeleton";
import { OauthSignIn } from "../../../../components/oauth/OauthSignIn";

export const metadata: Metadata = {
  title: "Connect an assistant",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

export default function OauthSignInPage() {
  return (
    <Suspense fallback={<AppBootSkeleton />}>
      <OauthSignIn />
    </Suspense>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { OauthConsent } from "../../../../components/oauth/OauthConsent";
import { OauthConsentSkeleton } from "../../../../components/oauth/OauthConsentSkeleton";

export const metadata: Metadata = {
  title: "Connect an assistant",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

export default function OauthConsentPage() {
  return (
    <Suspense fallback={<OauthConsentSkeleton />}>
      <OauthConsent />
    </Suspense>
  );
}

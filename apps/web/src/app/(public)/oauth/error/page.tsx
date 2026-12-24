import type { Metadata } from "next";
import { OauthError } from "../../../../components/oauth/OauthError";
import { brandName } from "../../../../lib/brand";

export const metadata: Metadata = {
  title: `This request didn't work · ${brandName}`,
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

export default function OauthErrorPage() {
  return <OauthError />;
}

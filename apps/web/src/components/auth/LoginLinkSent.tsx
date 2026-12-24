import { Suspense } from "react";
import { AuthBadgeIcon } from "./AuthBadgeIcon";
import { AuthHeading } from "./AuthHeading";
import { AuthStep } from "./AuthStep";
import { LoginLinkSentLinks } from "./LoginLinkSentLinks";
import { LoginLinkSentSearchLinks } from "./LoginLinkSentSearchLinks";

export function LoginLinkSent() {
  return (
    <AuthStep autoFocus={false} stepKey="login-link-sent">
      <AuthBadgeIcon kind="mail-open" />

      <AuthHeading
        subtitle="We sent you a login link. Open it on this device to finish signing in."
        title="Check your inbox"
      />
      <Suspense fallback={<LoginLinkSentLinks returnPath={null} />}>
        <LoginLinkSentSearchLinks />
      </Suspense>
    </AuthStep>
  );
}

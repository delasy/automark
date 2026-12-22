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

      <div className="mt-4">
        <AuthHeading
          subtitle="we sent you a login link. open it on this device to finish signing in."
          title="check your inbox"
        />
      </div>

      <Suspense fallback={<LoginLinkSentLinks returnPath={null} />}>
        <LoginLinkSentSearchLinks />
      </Suspense>
    </AuthStep>
  );
}

import { ArrowPathIcon } from "@heroicons/react/24/outline";
import { Button } from "@huglead/ui";
import { AuthBadgeIcon } from "../auth/AuthBadgeIcon";
import { AuthHeading } from "../auth/AuthHeading";
import { InviteShell } from "../invites/InviteShell";

interface OauthConsentLoadErrorProps {
  onRetry: () => void;
}

export function OauthConsentLoadError({ onRetry }: Readonly<OauthConsentLoadErrorProps>) {
  return (
    <InviteShell>
      <AuthBadgeIcon kind="failed" />
      <div className="mb-6" role="alert">
        <AuthHeading
          level={3}
          subtitle="Check your connection and try again."
          title="Couldn't load this request"
        />
      </div>
      <Button className="w-full" onClick={onRetry} size="lg">
        <ArrowPathIcon />
        Try again
      </Button>
    </InviteShell>
  );
}

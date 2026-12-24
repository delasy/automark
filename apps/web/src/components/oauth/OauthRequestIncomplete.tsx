import { routes } from "@huglead/shared/constants";
import { Button } from "@huglead/ui";
import { AuthBadgeIcon } from "../auth/AuthBadgeIcon";
import { AuthHeading } from "../auth/AuthHeading";
import { InviteShell } from "../invites/InviteShell";

export function OauthRequestIncomplete() {
  return (
    <InviteShell>
      <AuthBadgeIcon kind="warning" />
      <AuthHeading
        level={3}
        subtitle="Start again from your assistant."
        title="This link isn't complete"
      />
      <Button className="w-full" href={routes.home} size="lg" variant="outline">
        Go home
      </Button>
    </InviteShell>
  );
}

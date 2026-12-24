import { routes } from "@huglead/shared/constants";
import { Button } from "@huglead/ui";
import { AuthBadgeIcon } from "../auth/AuthBadgeIcon";
import { AuthHeading } from "../auth/AuthHeading";
import { InviteShell } from "../invites/InviteShell";

export function OauthError() {
  return (
    <InviteShell>
      <AuthBadgeIcon kind="failed" />
      <AuthHeading
        subtitle="Go back to where you started and try again. If an assistant sent you here, remove Huglead from it and add it again."
        title="This request didn't work"
      />
      <Button className="w-full" href={routes.home} size="lg" variant="outline">
        Go home
      </Button>
    </InviteShell>
  );
}

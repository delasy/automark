import { routes } from "@huglead/shared/constants";
import { Button } from "@huglead/ui";
import { AuthBadgeIcon } from "../auth/AuthBadgeIcon";
import { AuthHeading } from "../auth/AuthHeading";
import { InviteShell } from "./InviteShell";

export function InviteNotFound() {
  return (
    <InviteShell>
      <AuthBadgeIcon kind="warning" />
      <AuthHeading
        level={3}
        subtitle="This invitation link is invalid or no longer exists. Ask the organization to send a new one."
        title="Invite not found"
      />
      <Button className="w-full" href={routes.home} size="lg" variant="outline">
        Go home
      </Button>
    </InviteShell>
  );
}

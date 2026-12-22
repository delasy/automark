import { routes } from "@automark/shared/constants";
import { Button, Heading, Text } from "@automark/ui";
import { ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { InviteShell } from "./InviteShell";

export function InviteNotFound() {
  return (
    <InviteShell>
      <ExclamationTriangleIcon className="size-5 text-fg-muted" />
      <Heading level={3}>Invite not found</Heading>
      <Text className="text-fg-muted">
        This invitation link is invalid or no longer exists. Ask the team to send a new one.
      </Text>
      <Button href={routes.home} variant="outline">
        Go home
      </Button>
    </InviteShell>
  );
}

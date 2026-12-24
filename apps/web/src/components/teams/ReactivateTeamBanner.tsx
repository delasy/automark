"use client";

import { ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { routes } from "@huglead/shared/constants";
import { Button, cn, Text } from "@huglead/ui";
import { usePathname } from "next/navigation";
import { useActiveTeam } from "../../providers/ActiveTeamProvider";

export function ReactivateTeamBanner() {
  const team = useActiveTeam();
  const pathname = usePathname();
  const billingHref = routes.teamBilling(team.slug);
  const endedForOwner =
    team.accessState === "restricted" && team.viewerRole === "owner" && !team.onboardingRequired;

  if (!endedForOwner || pathname === billingHref) {
    return null;
  }

  return (
    <div
      className={cn(
        "flex flex-col gap-3 border-b border-warning-line bg-warning-tint px-5 py-3",
        "sm:flex-row sm:items-center",
      )}
    >
      <ExclamationTriangleIcon className="size-5 shrink-0 text-warning-ink" />
      <Text className="min-w-0 flex-1 text-sm text-fg-muted">
        Access is limited until your subscription is active again.
      </Text>
      <Button className="shrink-0" color="primary" href={billingHref} size="sm">
        Go to billing
      </Button>
    </div>
  );
}

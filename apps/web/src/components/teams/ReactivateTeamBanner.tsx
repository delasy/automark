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
        "flex flex-wrap items-center gap-x-2.75 gap-y-2.5 rounded-note bg-warning-note",
        "py-2.5 pr-3 pl-3.5",
      )}
    >
      <ExclamationTriangleIcon className="size-4.75 shrink-0 text-warning-ink" />
      <Text className="min-w-0 flex-1 text-warning-ink">
        Access is limited until your subscription is active again.
      </Text>
      <Button className="shrink-0 max-sm:w-full" color="primary" href={billingHref} size="sm">
        Go to billing
      </Button>
    </div>
  );
}

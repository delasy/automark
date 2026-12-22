"use client";

import { routes } from "@automark/shared/constants";
import { Button, cn, Text } from "@automark/ui";
import { ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { useActiveTeam } from "../../providers/ActiveTeamProvider";

export function ReactivateTeamBanner() {
  const team = useActiveTeam();

  if (team.onboardingRequired || team.accessState !== "restricted" || team.viewerRole !== "owner") {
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
        Team access is restricted until you reactivate its plan.
      </Text>
      <Button className="shrink-0" color="primary" href={routes.teamBilling(team.slug)} size="sm">
        Reactivate team
      </Button>
    </div>
  );
}

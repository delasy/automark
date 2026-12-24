"use client";

import { Button } from "@huglead/ui";
import { toast } from "sonner";
import { useKeepTeamPlan } from "../../../../hooks/useKeepTeamPlan";
import { getSubscriptionErrorMessage } from "./plan.util";

interface KeepSubscriptionActionProps {
  teamId: string;
}

export function KeepSubscriptionAction({ teamId }: Readonly<KeepSubscriptionActionProps>) {
  const keepSubscription = useKeepTeamPlan();

  const handleKeep = () => {
    keepSubscription.mutate(
      { teamId },
      {
        onError: (err) => {
          toast.error(getSubscriptionErrorMessage(err, "Failed to keep the subscription"));
        },
      },
    );
  };

  return (
    <Button
      color="neutral"
      disabled={keepSubscription.isPending}
      onClick={handleKeep}
      size="strip"
      variant="outline"
    >
      {keepSubscription.isPending ? "Keeping…" : "Keep subscription"}
    </Button>
  );
}

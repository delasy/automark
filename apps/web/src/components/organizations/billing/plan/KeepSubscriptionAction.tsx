"use client";

import { Button } from "@huglead/ui";
import { toast } from "sonner";
import { useKeepOrganizationPlan } from "../../../../hooks/useKeepOrganizationPlan";
import { getSubscriptionErrorMessage } from "./plan.util";

interface KeepSubscriptionActionProps {
  organizationId: string;
}

export function KeepSubscriptionAction({ organizationId }: Readonly<KeepSubscriptionActionProps>) {
  const keepSubscription = useKeepOrganizationPlan();

  const handleKeep = () => {
    keepSubscription.mutate(
      { organizationId },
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

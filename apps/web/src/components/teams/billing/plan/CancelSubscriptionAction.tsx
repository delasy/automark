"use client";

import type { PlanUsage, TeamPlanKey } from "@huglead/shared/constants";
import { Button, Presence } from "@huglead/ui";
import { useState } from "react";
import { toast } from "sonner";
import { useAfterDone } from "../../../../hooks/useAfterDone";
import { useCancelTeamPlan } from "../../../../hooks/useCancelTeamPlan";
import { ConfirmDialog } from "../../members/ConfirmDialog";
import { getCancelPlanConfirmCopy, getPlanMutationErrorMessage } from "./plan.util";

interface CancelSubscriptionActionProps {
  canCancel: boolean;
  periodEnd: string | null;
  planKey: TeamPlanKey;
  teamId: string;
  usage: PlanUsage;
}

export function CancelSubscriptionAction({
  canCancel,
  periodEnd,
  planKey,
  teamId,
  usage,
}: Readonly<CancelSubscriptionActionProps>) {
  const cancelSubscription = useCancelTeamPlan();
  const [confirming, setConfirming] = useState(false);
  const { afterDone } = useAfterDone(() => setConfirming(false));
  const cancelCopy = getCancelPlanConfirmCopy(planKey, periodEnd);

  const handleCancelSubscription = async () => {
    try {
      await cancelSubscription.mutateAsync({ teamId });
      afterDone(
        "Cancellation scheduled. Team access continues until the end of the billing period.",
      );
    } catch (err) {
      toast.error(
        getPlanMutationErrorMessage(err, "Failed to cancel the subscription", {
          plan: planKey,
          usage,
        }),
      );
    }
  };

  return (
    <>
      {canCancel ? (
        <Button
          className="shrink-0"
          color="danger"
          disabled={cancelSubscription.isPending}
          onClick={() => setConfirming(true)}
          size="sm"
          variant="outline"
        >
          Cancel subscription
        </Button>
      ) : null}

      <Presence>
        {confirming ? (
          <ConfirmDialog
            confirmLabel={cancelCopy.confirmLabel}
            description={cancelCopy.description}
            doneLabel={cancelCopy.doneLabel}
            failedLabel={cancelCopy.failedLabel}
            onClose={() => setConfirming(false)}
            onConfirm={() => void handleCancelSubscription()}
            pendingLabel={cancelCopy.pendingLabel}
            status={cancelSubscription.status}
            title={cancelCopy.title}
          />
        ) : null}
      </Presence>
    </>
  );
}

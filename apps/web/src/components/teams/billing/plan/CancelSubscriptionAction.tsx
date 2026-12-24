"use client";

import type { PlanUsage, TeamPlanKey } from "@huglead/shared/constants";
import { Button, Presence } from "@huglead/ui";
import { useState } from "react";
import { toast } from "sonner";
import { useAfterDone } from "../../../../hooks/useAfterDone";
import { useCancelTeamPlan } from "../../../../hooks/useCancelTeamPlan";
import { DIALOG_WIDTH_WIDE } from "../../../dialog-width";
import { ConfirmDialog } from "../../members/ConfirmDialog";
import { getCancelPlanConfirmCopy, getPlanMutationErrorMessage } from "./plan.util";

interface CancelSubscriptionActionProps {
  canCancel: boolean;
  periodEnd: string | null;
  planKey: TeamPlanKey;
  teamId: string;
  trialing: boolean;
  usage: PlanUsage;
}

export function CancelSubscriptionAction({
  canCancel,
  periodEnd,
  planKey,
  teamId,
  trialing,
  usage,
}: Readonly<CancelSubscriptionActionProps>) {
  const cancelSubscription = useCancelTeamPlan();
  const [confirming, setConfirming] = useState(false);
  const { afterDone } = useAfterDone(() => setConfirming(false));
  const cancelCopy = getCancelPlanConfirmCopy(planKey, periodEnd, trialing);

  const handleCancelSubscription = async () => {
    try {
      await cancelSubscription.mutateAsync({ teamId });
      afterDone(
        trialing
          ? "Trial renewal canceled. Access continues until the trial ends."
          : "Cancellation scheduled. Team access continues until the end of the billing period.",
      );
    } catch (err) {
      toast.error(
        getPlanMutationErrorMessage(err, "Failed to cancel the subscription", {
          plan: planKey,
          trialing,
          usage,
        }),
      );
    }
  };

  return (
    <>
      {canCancel ? (
        <Button
          color="danger"
          disabled={cancelSubscription.isPending}
          onClick={() => setConfirming(true)}
          size="strip"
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
            width={DIALOG_WIDTH_WIDE}
          />
        ) : null}
      </Presence>
    </>
  );
}

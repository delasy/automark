"use client";

import { Button, Presence } from "@huglead/ui";
import { useState } from "react";
import { toast } from "sonner";
import { useAfterDone } from "../../../../hooks/useAfterDone";
import { useCancelTeamPlan } from "../../../../hooks/useCancelTeamPlan";
import { failedLabel } from "../../../../lib/async-labels";
import { HumanDateText } from "../../../HumanDate";
import { ConfirmDialog } from "../../members/ConfirmDialog";
import { getSubscriptionErrorMessage } from "./plan.util";

interface CancelSubscriptionActionProps {
  canCancel: boolean;
  periodEnd: string | null;
  teamId: string;
}

export function CancelSubscriptionAction({
  canCancel,
  periodEnd,
  teamId,
}: Readonly<CancelSubscriptionActionProps>) {
  const cancelSubscription = useCancelTeamPlan();
  const [confirming, setConfirming] = useState(false);
  const { afterDone } = useAfterDone(() => setConfirming(false));

  const handleOpen = () => {
    cancelSubscription.reset();
    setConfirming(true);
  };

  const handleCancelSubscription = () => {
    cancelSubscription.mutate(
      { teamId },
      {
        onError: (err) => {
          toast.error(getSubscriptionErrorMessage(err, "Failed to cancel the subscription"));
        },
        onSuccess: () => afterDone(),
      },
    );
  };

  return (
    <>
      {canCancel && periodEnd !== null ? (
        <Button className="max-sm:-ml-3.5" color="neutral" onClick={handleOpen} variant="plain">
          Cancel subscription
        </Button>
      ) : null}

      <Presence>
        {confirming && periodEnd !== null ? (
          <ConfirmDialog
            confirmLabel="Cancel subscription"
            description={
              <>
                Your last day of access is <HumanDateText format="calendar" value={periodEnd} />.
                The subscription won&apos;t renew, and you can undo this before then.
              </>
            }
            doneLabel="Canceled"
            failedLabel={failedLabel("cancel")}
            onClose={() => setConfirming(false)}
            onConfirm={handleCancelSubscription}
            pendingLabel="Canceling…"
            status={cancelSubscription.status}
            title="Cancel your subscription?"
          />
        ) : null}
      </Presence>
    </>
  );
}

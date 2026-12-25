"use client";

import { Button, Presence } from "@huglead/ui";
import { useState } from "react";
import { toast } from "sonner";
import { useAfterDone } from "../../../../hooks/useAfterDone";
import { useCancelOrganizationPlan } from "../../../../hooks/useCancelOrganizationPlan";
import { failedLabel } from "../../../../lib/async-labels";
import { HumanDateText } from "../../../HumanDate";
import { DIALOG_WIDTH_WIDE } from "../../../dialog-width";
import { ConfirmDialog } from "../../members/ConfirmDialog";
import { getSubscriptionErrorMessage } from "./plan.util";

interface CancelSubscriptionActionProps {
  canCancel: boolean;
  periodEnd: string | null;
  organizationId: string;
}

export function CancelSubscriptionAction({
  canCancel,
  periodEnd,
  organizationId,
}: Readonly<CancelSubscriptionActionProps>) {
  const cancelSubscription = useCancelOrganizationPlan();
  const [confirming, setConfirming] = useState(false);
  const { afterDone } = useAfterDone(() => setConfirming(false));

  const handleOpen = () => {
    cancelSubscription.reset();
    setConfirming(true);
  };

  const handleCancelSubscription = () => {
    cancelSubscription.mutate(
      { organizationId },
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
        <Button color="danger" onClick={handleOpen} size="strip" variant="outline">
          Cancel subscription
        </Button>
      ) : null}

      <Presence>
        {confirming && periodEnd !== null ? (
          <ConfirmDialog
            cancelLabel="Go back"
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
            width={DIALOG_WIDTH_WIDE}
          />
        ) : null}
      </Presence>
    </>
  );
}

"use client";

import { Button, Presence } from "@huglead/ui";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { useInvalidateTeamPlan, useTeamPlanCheckout } from "../../../../hooks/useTeamPlanCheckout";
import { getCheckoutErrorMessage, isPaymentConfirming } from "./plan.util";
import { PlanCheckoutDialog } from "./PlanCheckoutDialog";

interface SubscribeActionProps {
  disabled: boolean;
  onActivationPending: () => void;
  teamId: string;
}

export function SubscribeAction({
  disabled,
  onActivationPending,
  teamId,
}: Readonly<SubscribeActionProps>) {
  const checkout = useTeamPlanCheckout();
  const invalidateTeamPlan = useInvalidateTeamPlan(teamId);
  const [transactionId, setTransactionId] = useState<string | null>(null);

  const handleSubscribe = () => {
    checkout.mutate(
      { teamId },
      {
        onError: (err) => {
          if (isPaymentConfirming(err)) {
            onActivationPending();
            return;
          }

          toast.error(getCheckoutErrorMessage(err));
        },
        onSuccess: (result) => setTransactionId(result.transactionId),
      },
    );
  };

  const handleCompleted = useCallback(() => {
    setTransactionId(null);
    onActivationPending();
    invalidateTeamPlan();
  }, [invalidateTeamPlan, onActivationPending]);

  return (
    <>
      <Button disabled={disabled || checkout.isPending} onClick={handleSubscribe}>
        {checkout.isPending ? "Opening checkout…" : "Subscribe"}
      </Button>

      <Presence>
        {transactionId === null ? null : (
          <PlanCheckoutDialog
            onCancel={() => setTransactionId(null)}
            onCompleted={handleCompleted}
            transactionId={transactionId}
          />
        )}
      </Presence>
    </>
  );
}

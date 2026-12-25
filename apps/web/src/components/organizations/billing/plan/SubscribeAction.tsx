"use client";

import { Button, Presence } from "@huglead/ui";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import {
  useInvalidateOrganizationPlan,
  useOrganizationPlanCheckout,
} from "../../../../hooks/useOrganizationPlanCheckout";
import { getCheckoutErrorMessage, isPaymentConfirming } from "./plan.util";
import { PlanCheckoutDialog } from "./PlanCheckoutDialog";

interface SubscribeActionProps {
  disabled: boolean;
  onActivationPending: () => void;
  organizationId: string;
}

export function SubscribeAction({
  disabled,
  onActivationPending,
  organizationId,
}: Readonly<SubscribeActionProps>) {
  const checkout = useOrganizationPlanCheckout();
  const invalidateOrganizationPlan = useInvalidateOrganizationPlan(organizationId);
  const [transactionId, setTransactionId] = useState<string | null>(null);

  const handleSubscribe = () => {
    checkout.mutate(
      { organizationId },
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
    invalidateOrganizationPlan();
  }, [invalidateOrganizationPlan, onActivationPending]);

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

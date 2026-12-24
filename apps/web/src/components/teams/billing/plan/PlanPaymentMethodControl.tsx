"use client";

import { CreditCardIcon } from "@heroicons/react/24/outline";
import { Button } from "@huglead/ui";
import { toast } from "sonner";
import { useAfterPageRestore } from "../../../../hooks/useAfterPageRestore";
import { useTeamPaymentMethodLink } from "../../../../hooks/useTeamPaymentMethodLink";
import { getPaymentMethodErrorMessage } from "./plan.util";

interface PlanPaymentMethodControlProps {
  primary: boolean;
  teamId: string;
}

export function PlanPaymentMethodControl({
  primary,
  teamId,
}: Readonly<PlanPaymentMethodControlProps>) {
  const paymentMethodLink = useTeamPaymentMethodLink();
  useAfterPageRestore(paymentMethodLink.reset);

  const pending = paymentMethodLink.isPending || paymentMethodLink.isSuccess;

  const handleOpen = () => {
    paymentMethodLink.mutate(
      { teamId },
      {
        onSuccess: ({ url }) => window.location.assign(url),
        onError: (err) => {
          toast.error(getPaymentMethodErrorMessage(err));
        },
      },
    );
  };

  return (
    <Button
      color={primary ? "primary" : "neutral"}
      disabled={pending}
      onClick={handleOpen}
      size="strip"
      variant={primary ? "solid" : "outline"}
    >
      <CreditCardIcon />
      {pending ? "Opening…" : "Update payment method"}
    </Button>
  );
}

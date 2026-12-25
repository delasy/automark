"use client";

import { CreditCardIcon } from "@heroicons/react/24/outline";
import { Button } from "@huglead/ui";
import { toast } from "sonner";
import { useAfterPageRestore } from "../../../../hooks/useAfterPageRestore";
import { useOrganizationPaymentMethodLink } from "../../../../hooks/useOrganizationPaymentMethodLink";
import { getPaymentMethodErrorMessage } from "./plan.util";

interface PlanPaymentMethodControlProps {
  organizationId: string;
  primary: boolean;
}

export function PlanPaymentMethodControl({
  primary,
  organizationId,
}: Readonly<PlanPaymentMethodControlProps>) {
  const paymentMethodLink = useOrganizationPaymentMethodLink();
  useAfterPageRestore(paymentMethodLink.reset);

  const pending = paymentMethodLink.isPending || paymentMethodLink.isSuccess;

  const handleOpen = () => {
    paymentMethodLink.mutate(
      { organizationId },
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

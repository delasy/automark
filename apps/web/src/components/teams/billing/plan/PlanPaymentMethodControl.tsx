"use client";

import { CreditCardIcon } from "@heroicons/react/24/outline";
import { Button } from "@huglead/ui";
import { useEffect, useState } from "react";
import { toast } from "sonner";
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
  const { reset } = paymentMethodLink;
  const [navigating, setNavigating] = useState(false);

  useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) {
        return;
      }

      setNavigating(false);
      reset();
    };

    window.addEventListener("pageshow", handlePageShow);
    return () => window.removeEventListener("pageshow", handlePageShow);
  }, [reset]);

  const pending = paymentMethodLink.isPending || navigating;

  const handleOpen = () => {
    paymentMethodLink.mutate(
      { teamId },
      {
        onSuccess: ({ url }) => {
          setNavigating(true);
          window.location.assign(url);
        },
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

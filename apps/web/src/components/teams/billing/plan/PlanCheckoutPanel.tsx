"use client";

import { Heading, Text } from "@huglead/ui";
import { useId } from "react";
import { PLAN_MONTHLY_PRICE } from "../../../../content/plan-price";
import { PlanPaymentFrame } from "./PlanPaymentFrame";

interface PlanCheckoutPanelProps {
  onCompleted: () => void;
  transactionId: string;
}

export function PlanCheckoutPanel({
  onCompleted,
  transactionId,
}: Readonly<PlanCheckoutPanelProps>) {
  const headingId = useId();

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Heading id={headingId} level={4}>
          Subscribe to Huglead
        </Heading>

        <Text className="text-sm text-pretty text-fg-muted">
          {PLAN_MONTHLY_PRICE}, plus tax. Billed today, then every month until you cancel.
        </Text>
      </div>

      <PlanPaymentFrame onCompleted={onCompleted} transactionId={transactionId} />
    </section>
  );
}

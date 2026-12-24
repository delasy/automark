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
      <div className="flex flex-col gap-1.25 rounded-card bg-accent-wash px-4.5 pt-3.5 pb-4.5">
        <Heading className="text-lead/5.75" id={headingId} level={4}>
          Subscribe to Huglead
        </Heading>

        <Text className="text-pretty text-fg-soft">
          {PLAN_MONTHLY_PRICE}, plus tax. Billed today, then every month until you cancel.
        </Text>
      </div>

      <PlanPaymentFrame
        frameClassName="max-[24rem]:-mx-3"
        onCompleted={onCompleted}
        transactionId={transactionId}
      />
    </section>
  );
}

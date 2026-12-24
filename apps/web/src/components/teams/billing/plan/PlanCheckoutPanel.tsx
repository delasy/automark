"use client";

import { cn, Heading, Text } from "@huglead/ui";
import dynamic from "next/dynamic";
import { useId } from "react";
import { PLAN_MONTHLY_PRICE } from "../../../../content/plan-price";
import type { CheckoutAnalyticsContext } from "../../../../hooks/usePaddle";

const PaddleCheckoutFrame = dynamic(
  () => import("../../../paddle/PaddleCheckoutFrame").then((module) => module.PaddleCheckoutFrame),
  { loading: () => <Text className="text-sm text-fg-muted">Loading checkout…</Text>, ssr: false },
);

interface PlanCheckoutPanelProps {
  analytics?: CheckoutAnalyticsContext;
  frameClassName?: string;
  onCompleted: () => void;
  transactionId: string;
}

export function PlanCheckoutPanel({
  analytics,
  frameClassName,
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

      <div
        aria-label="Payment details"
        className={cn("overflow-x-auto", frameClassName)}
        role="group"
      >
        <PaddleCheckoutFrame
          analytics={analytics}
          onCompleted={onCompleted}
          transactionId={transactionId}
        />
      </div>
    </section>
  );
}

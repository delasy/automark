"use client";

import { cn, Text } from "@huglead/ui";
import dynamic from "next/dynamic";
import type { CheckoutAnalyticsContext } from "../../../../hooks/usePaddle";

const PaddleCheckoutFrame = dynamic(
  () => import("../../../paddle/PaddleCheckoutFrame").then((module) => module.PaddleCheckoutFrame),
  { loading: () => <Text className="text-sm text-fg-muted">Loading checkout…</Text>, ssr: false },
);

interface PlanPaymentFrameProps {
  analytics?: CheckoutAnalyticsContext;
  className?: string;
  onCompleted: () => void;
  transactionId: string;
}

export function PlanPaymentFrame({
  analytics,
  className,
  onCompleted,
  transactionId,
}: Readonly<PlanPaymentFrameProps>) {
  return (
    <div aria-label="Payment details" className={cn("overflow-x-auto", className)} role="group">
      <PaddleCheckoutFrame
        analytics={analytics}
        onCompleted={onCompleted}
        transactionId={transactionId}
      />
    </div>
  );
}

"use client";

import dynamic from "next/dynamic";
import type { CheckoutAnalyticsContext } from "../../../../hooks/usePaddle";
import { PaddleCheckoutLoading } from "../../../paddle/PaddleCheckoutLoading";

const PaddleCheckoutFrame = dynamic(
  () => import("../../../paddle/PaddleCheckoutFrame").then((module) => module.PaddleCheckoutFrame),
  { loading: () => <PaddleCheckoutLoading />, ssr: false },
);

interface PlanPaymentFrameProps {
  analytics?: CheckoutAnalyticsContext;
  frameClassName?: string;
  onCompleted: () => void;
  transactionId: string;
}

export function PlanPaymentFrame({
  analytics,
  frameClassName,
  onCompleted,
  transactionId,
}: Readonly<PlanPaymentFrameProps>) {
  return (
    <div aria-label="Payment details" className="min-w-0" role="group">
      <PaddleCheckoutFrame
        analytics={analytics}
        frameClassName={frameClassName}
        onCompleted={onCompleted}
        transactionId={transactionId}
      />
    </div>
  );
}

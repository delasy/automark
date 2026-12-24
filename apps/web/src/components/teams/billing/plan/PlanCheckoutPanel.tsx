"use client";

import type { BillingInterval, SelfServeTeamPlanKey } from "@huglead/shared/constants";
import { planLabels } from "@huglead/shared/constants";
import type { SelfServePlanPricesDto } from "@huglead/shared/dtos";
import { cn, Heading, Text } from "@huglead/ui";
import dynamic from "next/dynamic";
import { useId } from "react";
import type { CheckoutAnalyticsContext } from "../../../../hooks/usePaddle";
import { formatPlanCyclePrice, formatPlanMemberCap } from "../../../../lib/plan-display.util";
import { SummaryList } from "../../SummaryList";
import { getCheckoutTerms, resolveSelfServePlanPrice } from "./plan.util";

const PaddleCheckoutFrame = dynamic(
  () => import("../../../paddle/PaddleCheckoutFrame").then((module) => module.PaddleCheckoutFrame),
  { loading: () => <Text className="text-sm text-fg-muted">Loading checkout…</Text>, ssr: false },
);

interface PlanCheckoutPanelProps {
  analytics?: CheckoutAnalyticsContext;
  frameClassName?: string;
  interval: BillingInterval;
  onCompleted: () => void;
  plan: SelfServeTeamPlanKey;
  prices: SelfServePlanPricesDto;
  stepSummary?: boolean;
  transactionId: string;
}

export function PlanCheckoutPanel({
  analytics,
  frameClassName,
  interval,
  onCompleted,
  plan,
  prices,
  stepSummary = false,
  transactionId,
}: Readonly<PlanCheckoutPanelProps>) {
  const headingId = useId();
  const price = resolveSelfServePlanPrice(plan, prices, interval);

  if (price === null) {
    return (
      <Text className="text-sm text-fg-muted">
        The price is unavailable right now. Close checkout and try again.
      </Text>
    );
  }

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-4">
      <Heading id={headingId} level={4}>
        Subscribe to {planLabels[plan]}
      </Heading>

      <SummaryList
        emphasizeTotal={stepSummary}
        rows={[
          { label: "Selected plan", value: planLabels[plan] },
          { label: "Members", value: formatPlanMemberCap(plan) },
        ]}
        total={{ label: "Billed today", value: formatPlanCyclePrice(plan, price, interval) }}
      />

      <Text className={cn("text-fg-muted", stepSummary ? "text-xs" : "text-sm")}>
        {getCheckoutTerms(interval)}
      </Text>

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

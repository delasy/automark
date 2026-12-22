"use client";

import type { BillingInterval, SelfServeTeamPlanKey } from "@automark/shared/constants";
import { planLabels } from "@automark/shared/constants";
import type { SelfServePlanPricesDto, TeamPlanPriceDto } from "@automark/shared/dtos";
import { formatCurrency } from "@automark/shared/utils";
import { cn, Heading, Text } from "@automark/ui";
import dynamic from "next/dynamic";
import { useId } from "react";
import type { CheckoutAnalyticsContext } from "../../../../hooks/usePaddle";
import {
  billingIntervalLabels,
  formatPlanCyclePrice,
  formatPlanMemberCap,
} from "../../../../lib/plan-display.util";
import { SummaryList, type SummaryRow } from "../../SummaryList";
import { getCheckoutTerms, type PlanCheckoutOffer, resolveSelfServePlanPrice } from "./plan.util";

const PaddleCheckoutFrame = dynamic(
  () => import("../../../paddle/PaddleCheckoutFrame").then((module) => module.PaddleCheckoutFrame),
  { loading: () => <Text className="text-sm text-fg-muted">Loading checkout…</Text>, ssr: false },
);

interface PlanCheckoutPanelProps {
  analytics?: CheckoutAnalyticsContext;
  frameClassName?: string;
  interval: BillingInterval;
  offer: PlanCheckoutOffer;
  onCompleted: () => void;
  plan: SelfServeTeamPlanKey;
  prices: SelfServePlanPricesDto;
  stepSummary?: boolean;
  transactionId: string;
}

interface CheckoutSummary {
  heading: string;
  rows: ReadonlyArray<SummaryRow>;
  total: SummaryRow;
}

interface CheckoutSummaryInput {
  interval: BillingInterval;
  offer: PlanCheckoutOffer;
  plan: SelfServeTeamPlanKey;
  price: TeamPlanPriceDto;
  stepSummary: boolean;
}

function buildCheckoutSummary({
  interval,
  offer,
  plan,
  price,
  stepSummary,
}: CheckoutSummaryInput): CheckoutSummary {
  const planRows: ReadonlyArray<SummaryRow> = [
    { label: "Selected plan", value: planLabels[plan] },
    { label: "Members", value: formatPlanMemberCap(plan) },
  ];
  const cyclePrice = formatPlanCyclePrice(plan, price, interval);

  if (offer === "trial") {
    return {
      heading: "Start your 7-day trial",
      rows: [
        ...planRows,
        { label: "Trial", value: "7 days" },
        {
          label: "Due today",
          value: formatCurrency(0, { currency: price.currency, minorUnits: stepSummary }),
        },
      ],
      total: { label: `${billingIntervalLabels[interval]} renewal after trial`, value: cyclePrice },
    };
  }

  return {
    heading: `Subscribe to ${planLabels[plan]}`,
    rows: planRows,
    total: { label: "Billed today", value: cyclePrice },
  };
}

export function PlanCheckoutPanel({
  analytics,
  frameClassName,
  interval,
  offer,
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
        The renewal price is unavailable right now. Close checkout and try again.
      </Text>
    );
  }

  const summary = buildCheckoutSummary({ interval, offer, plan, price, stepSummary });

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-4">
      <Heading id={headingId} level={4}>
        {summary.heading}
      </Heading>

      <SummaryList emphasizeTotal={stepSummary} rows={summary.rows} total={summary.total} />

      <Text className={cn("text-fg-muted", stepSummary ? "text-xs" : "text-sm")}>
        {getCheckoutTerms(offer, interval)}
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

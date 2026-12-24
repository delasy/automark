"use client";

import type { BillingInterval, SelfServeTeamPlanKey } from "@huglead/shared/constants";
import { planLabels } from "@huglead/shared/constants";
import type { SelfServePlanPricesDto, TeamPlanPriceDto } from "@huglead/shared/dtos";
import { formatCurrency } from "@huglead/shared/utils";
import { cn, Heading, Text } from "@huglead/ui";
import dynamic from "next/dynamic";
import { useId } from "react";
import type { CheckoutAnalyticsContext } from "../../../../hooks/usePaddle";
import {
  billingIntervalLabels,
  formatPlanCyclePrice,
  formatPlanMemberCap,
} from "../../../../lib/plan-display.util";
import { PaddleCheckoutLoading } from "../../../paddle/PaddleCheckoutLoading";
import { SummaryList, type SummaryRow } from "../../SummaryList";
import { getCheckoutTerms, type PlanCheckoutOffer, resolveSelfServePlanPrice } from "./plan.util";

const PaddleCheckoutFrame = dynamic(
  () => import("../../../paddle/PaddleCheckoutFrame").then((module) => module.PaddleCheckoutFrame),
  { loading: () => <PaddleCheckoutLoading />, ssr: false },
);

const PAYMENT_HEADING = "Payment details";

const STEP_CARD_CLASS = cn("rounded-feature bg-bg p-4.5 shadow-panel sm:p-7");

interface PlanCheckoutPanelProps {
  analytics?: CheckoutAnalyticsContext;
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
  interval,
  offer,
  onCompleted,
  plan,
  prices,
  stepSummary = false,
  transactionId,
}: Readonly<PlanCheckoutPanelProps>) {
  const headingId = useId();
  const paymentHeadingId = useId();
  const price = resolveSelfServePlanPrice(plan, prices, interval);

  if (price === null) {
    return (
      <Text className={cn("text-fg-soft", stepSummary ? STEP_CARD_CLASS : null)}>
        The renewal price is unavailable right now. Close checkout and try again.
      </Text>
    );
  }

  const summary = buildCheckoutSummary({ interval, offer, plan, price, stepSummary });
  const terms = (
    <Text
      className={cn(
        "text-label/5 text-pretty text-fg-muted",
        stepSummary ? "mt-auto pt-1 lg:pt-5" : null,
      )}
    >
      {getCheckoutTerms(offer, interval)}
    </Text>
  );

  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        stepSummary ? "grid gap-3.5 lg:grid-cols-[22.5rem_minmax(0,1fr)]" : "flex flex-col gap-4",
      )}
    >
      <div
        className={cn(
          "flex flex-col bg-accent-wash",
          stepSummary
            ? "gap-4 rounded-feature p-4.5 ring ring-accent/14 sm:p-7"
            : "gap-3.75 rounded-card px-4.5 pt-3.5 pb-4.5",
        )}
      >
        <Heading
          className={cn(stepSummary ? "mb-0.75" : "text-lead/5.75")}
          id={headingId}
          level={4}
        >
          {summary.heading}
        </Heading>

        <SummaryList rows={summary.rows} tone="accent" total={summary.total} />

        {stepSummary ? terms : null}
      </div>

      {stepSummary ? null : terms}

      <div
        aria-label={stepSummary ? undefined : PAYMENT_HEADING}
        aria-labelledby={stepSummary ? paymentHeadingId : undefined}
        className={cn("min-w-0", stepSummary ? STEP_CARD_CLASS : null)}
        role="group"
      >
        {stepSummary ? (
          <Heading className="mb-4.5" id={paymentHeadingId} level={4}>
            {PAYMENT_HEADING}
          </Heading>
        ) : null}

        <PaddleCheckoutFrame
          analytics={analytics}
          frameClassName={cn(stepSummary ? "max-sm:-mx-4.5" : "max-[24rem]:-mx-3")}
          onCompleted={onCompleted}
          transactionId={transactionId}
        />
      </div>
    </section>
  );
}

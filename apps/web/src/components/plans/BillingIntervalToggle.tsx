"use client";

import { type BillingInterval, billingIntervals } from "@automark/shared/constants";
import { Badge, cn, SegmentedControl, type SegmentedControlOption } from "@automark/ui";
import { annualSavingsLabel, billingIntervalLabels } from "../../lib/plan-display.util";

const INTERVAL_OPTIONS: readonly SegmentedControlOption<BillingInterval>[] = billingIntervals.map(
  (interval) => ({
    label: (
      <>
        {billingIntervalLabels[interval]}
        {interval === "year" ? <Badge>{annualSavingsLabel}</Badge> : null}
      </>
    ),
    value: interval,
  }),
);

interface BillingIntervalToggleProps {
  className?: string;
  disabled?: boolean;
  onChange: (interval: BillingInterval) => void;
  value: BillingInterval;
}

export function BillingIntervalToggle({
  className,
  disabled = false,
  onChange,
  value,
}: Readonly<BillingIntervalToggleProps>) {
  return (
    <SegmentedControl
      aria-label="Billing cycle"
      className={cn("self-start", className)}
      disabled={disabled}
      onChange={onChange}
      options={INTERVAL_OPTIONS}
      value={value}
    />
  );
}

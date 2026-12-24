"use client";

import { type BillingInterval, billingIntervals } from "@huglead/shared/constants";
import {
  Chip,
  cn,
  SegmentedControl,
  type SegmentedControlOption,
  type SegmentedControlProps,
} from "@huglead/ui";
import { annualSavingsLabel, billingIntervalLabels } from "../../lib/plan-display.util";

const INTERVAL_OPTIONS: readonly SegmentedControlOption<BillingInterval>[] = billingIntervals.map(
  (interval) => ({
    label: (
      <>
        {billingIntervalLabels[interval]}
        {interval === "year" ? <Chip color="accent">{annualSavingsLabel}</Chip> : null}
      </>
    ),
    value: interval,
  }),
);

interface BillingIntervalToggleProps {
  className?: string;
  disabled?: boolean;
  onChange: (interval: BillingInterval) => void;
  size?: SegmentedControlProps<BillingInterval>["size"];
  value: BillingInterval;
}

export function BillingIntervalToggle({
  className,
  disabled = false,
  onChange,
  size,
  value,
}: Readonly<BillingIntervalToggleProps>) {
  return (
    <SegmentedControl
      aria-label="Billing cycle"
      className={cn("self-start", className)}
      disabled={disabled}
      onChange={onChange}
      options={INTERVAL_OPTIONS}
      size={size}
      value={value}
    />
  );
}

"use client";

import type { BillingInterval } from "@huglead/shared/constants";
import { type ReactNode, useState } from "react";
import { BillingIntervalToggle } from "../plans/BillingIntervalToggle";

interface PricingIntervalScopeProps {
  children: ReactNode;
}

export function PricingIntervalScope({ children }: Readonly<PricingIntervalScopeProps>) {
  const [billingInterval, setBillingInterval] = useState<BillingInterval>("month");

  return (
    <div className="group/interval mt-8 flex flex-col gap-6" data-interval={billingInterval}>
      <BillingIntervalToggle onChange={setBillingInterval} size="md" value={billingInterval} />
      {children}
    </div>
  );
}

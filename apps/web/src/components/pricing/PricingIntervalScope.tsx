"use client";

import type { BillingInterval } from "@automark/shared/constants";
import { type ReactNode, useState } from "react";
import { BillingIntervalToggle } from "../plans/BillingIntervalToggle";

interface PricingIntervalScopeProps {
  children: ReactNode;
}

export function PricingIntervalScope({ children }: Readonly<PricingIntervalScopeProps>) {
  const [billingInterval, setBillingInterval] = useState<BillingInterval>("month");

  return (
    <div className="group/interval mt-8 flex flex-col gap-6" data-interval={billingInterval}>
      <BillingIntervalToggle
        className="max-sm:[&>[role=radio]]:min-h-11"
        onChange={setBillingInterval}
        value={billingInterval}
      />
      {children}
    </div>
  );
}

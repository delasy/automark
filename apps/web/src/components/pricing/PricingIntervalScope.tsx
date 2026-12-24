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
    <div
      className="group/interval mt-5 flex flex-col gap-4.5 md:mt-7.5 md:gap-7"
      data-interval={billingInterval}
    >
      <BillingIntervalToggle
        className="self-center"
        onChange={setBillingInterval}
        size="md"
        value={billingInterval}
      />
      {children}
    </div>
  );
}

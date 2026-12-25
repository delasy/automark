"use client";

import { CheckIcon } from "@heroicons/react/24/outline";
import type { ProductDto } from "@huglead/shared/dtos";
import { cn, Text } from "@huglead/ui";
import { customerLines, type CustomerLineState } from "../../lib/customer-progress";
import { LoadingRing } from "../LoadingRing";

const STATE_NAMES: Readonly<Record<CustomerLineState, string>> = {
  active: "in progress",
  done: "done",
  waiting: "not started",
};

interface CustomerLineIconProps {
  state: CustomerLineState;
}

function CustomerLineIcon({ state }: Readonly<CustomerLineIconProps>) {
  switch (state) {
    case "active":
      return <LoadingRing size="sm" />;
    case "done":
      return (
        <span className="grid size-5 shrink-0 place-items-center rounded-full bg-success text-bg">
          <CheckIcon className="size-3" strokeWidth={3} />
        </span>
      );
    case "waiting":
      return (
        <span className="size-5 shrink-0 rounded-full inset-ring-[1.5px] inset-ring-border-strong" />
      );
  }
}

interface OnboardingCustomerProgressProps {
  product: ProductDto | null;
}

export function OnboardingCustomerProgress({ product }: Readonly<OnboardingCustomerProgressProps>) {
  return (
    <ul className="flex flex-col gap-4">
      {customerLines(product).map(({ label, state }) => (
        <li aria-atomic="true" className="flex items-center gap-3" key={label}>
          <CustomerLineIcon state={state} />
          <Text
            as="span"
            className={cn(
              "min-w-0 text-card/5.5 font-medium",
              state === "waiting" ? "text-fg-muted" : null,
            )}
          >
            {label}
            <span className="sr-only">, {STATE_NAMES[state]}</span>
          </Text>
        </li>
      ))}
    </ul>
  );
}

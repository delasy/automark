"use client";

import { EnvelopeIcon } from "@heroicons/react/24/outline";
import { planLabels } from "@huglead/shared/constants";
import { Button, cn, Text } from "@huglead/ui";
import { CONTACT_SALES_HREF, enterpriseOfferSummary } from "../../../../lib/plan-display.util";

type PlanEnterpriseRowVariant = "flat" | "floating" | "inset";

const VARIANT_CLASS: Readonly<Record<PlanEnterpriseRowVariant, string>> = {
  flat: cn("border-t border-border bg-bg-elevated px-4 py-3 sm:px-5 sm:py-3.25"),
  floating: cn(
    "rounded-panel bg-bg/75 py-3 pr-3 pl-4.5 ring ring-border-sky",
    "md:py-3.5 md:pr-3.5 md:pl-5",
  ),
  inset: cn("rounded-card bg-bg-elevated py-3.25 pr-3.5 pl-4.5"),
};

interface PlanEnterpriseRowProps {
  variant?: PlanEnterpriseRowVariant;
}

export function PlanEnterpriseRow({ variant = "floating" }: Readonly<PlanEnterpriseRowProps>) {
  return (
    <div className={cn("flex w-full items-center justify-between gap-3", VARIANT_CLASS[variant])}>
      <Text
        className={cn("min-w-0 text-fg-soft", variant === "floating" ? "text-row/5" : "text-sm/5")}
      >
        <strong className="font-semibold text-fg">{planLabels.enterprise}</strong>
        <span className="max-md:hidden">: </span>
        <span className="max-md:block max-md:text-label/5 max-md:text-fg-muted">
          {enterpriseOfferSummary}
        </span>
      </Text>

      <Button color="neutral" href={CONTACT_SALES_HREF} size="sm" variant="outline">
        <EnvelopeIcon />
        Contact
      </Button>
    </div>
  );
}

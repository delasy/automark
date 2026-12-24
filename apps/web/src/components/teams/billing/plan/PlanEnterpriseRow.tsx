"use client";

import { EnvelopeIcon } from "@heroicons/react/24/outline";
import { planLabels } from "@huglead/shared/constants";
import { Button, cn, Text } from "@huglead/ui";
import { CONTACT_SALES_HREF, enterpriseOfferSummary } from "../../../../lib/plan-display.util";

export function PlanEnterpriseRow() {
  return (
    <div
      className={cn(
        "flex w-full items-center justify-between gap-3 rounded-panel bg-bg/75 ring ring-border-sky",
        "py-3 pr-3 pl-4.5 md:py-3.5 md:pr-3.5 md:pl-5",
      )}
    >
      <Text className="min-w-0 text-row/5 text-fg-soft">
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

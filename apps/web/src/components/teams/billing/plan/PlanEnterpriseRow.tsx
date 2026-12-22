"use client";

import { planLabels } from "@automark/shared/constants";
import { Button, cn, Text } from "@automark/ui";
import { EnvelopeIcon } from "@heroicons/react/24/outline";
import { CONTACT_SALES_HREF, enterpriseOfferSummary } from "../../../../lib/plan-display.util";

export function PlanEnterpriseRow() {
  return (
    <div
      className={cn(
        "flex max-w-full flex-wrap items-center justify-center gap-x-4 gap-y-2 self-center",
        "rounded-card px-4 py-3 inset-ring inset-ring-border",
      )}
    >
      <Text className="min-w-0 text-sm text-fg-muted">
        <strong className="font-medium text-fg">{planLabels.enterprise}</strong>
        {` · ${enterpriseOfferSummary}`}
      </Text>

      <Button color="neutral" href={CONTACT_SALES_HREF} size="sm" variant="outline">
        <EnvelopeIcon className="size-4" />
        Contact
      </Button>
    </div>
  );
}

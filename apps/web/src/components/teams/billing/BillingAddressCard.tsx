"use client";

import type { BillingAddressDto } from "@automark/shared/dtos";
import { Button, cn } from "@automark/ui";
import { PencilSquareIcon } from "@heroicons/react/24/outline";
import { countryName } from "./countries";

function formatLocality(address: BillingAddressDto): string {
  const region = [address.state, address.postalCode].filter(Boolean).join(" ");

  return [address.city, region].filter(Boolean).join(", ");
}

interface BillingAddressCardProps {
  address: BillingAddressDto;
  onEdit: () => void;
}

export function BillingAddressCard({ address, onEdit }: Readonly<BillingAddressCardProps>) {
  return (
    <div
      className={cn(
        "flex items-start justify-between gap-4 p-4",
        "rounded-card bg-bg-elevated inset-ring inset-ring-border",
      )}
    >
      <address className="flex min-w-0 flex-col text-sm/5 wrap-break-word text-fg-muted not-italic">
        <span className="font-medium text-fg">{address.name}</span>
        <span>{address.line1}</span>
        {address.line2 === null || address.line2 === "" ? null : <span>{address.line2}</span>}
        <span>{formatLocality(address)}</span>
        <span>{countryName(address.country) ?? address.country}</span>
      </address>

      <Button className="shrink-0" color="neutral" onClick={onEdit} size="sm" variant="outline">
        <PencilSquareIcon className="size-4" />
        Edit
      </Button>
    </div>
  );
}

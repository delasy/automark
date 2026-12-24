"use client";

import { PencilSquareIcon } from "@heroicons/react/24/outline";
import type { BillingAddressDto } from "@huglead/shared/dtos";
import { Button } from "@huglead/ui";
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
    <div className="flex items-start justify-between gap-4">
      <address className="flex min-w-0 flex-col gap-0.5 text-row/5.25 wrap-break-word text-fg-soft not-italic">
        <span className="font-medium text-fg">{address.name}</span>
        <span>{address.line1}</span>
        {address.line2 === null || address.line2 === "" ? null : <span>{address.line2}</span>}
        <span>{formatLocality(address)}</span>
        <span>{countryName(address.country) ?? address.country}</span>
      </address>

      <Button color="neutral" onClick={onEdit} size="sm" variant="outline">
        <PencilSquareIcon />
        Edit
      </Button>
    </div>
  );
}

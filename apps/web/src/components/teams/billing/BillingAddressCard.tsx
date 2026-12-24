"use client";

import { PencilSquareIcon } from "@heroicons/react/24/outline";
import type { BillingAddressDto } from "@huglead/shared/dtos";
import { Button } from "@huglead/ui";
import { BillingAddressLines } from "./BillingAddressLines";

interface BillingAddressCardProps {
  address: BillingAddressDto;
  onEdit: () => void;
}

export function BillingAddressCard({ address, onEdit }: Readonly<BillingAddressCardProps>) {
  return (
    <div className="flex items-start justify-between gap-4">
      <BillingAddressLines address={address} />

      <Button color="neutral" onClick={onEdit} size="sm" variant="outline">
        <PencilSquareIcon />
        Edit
      </Button>
    </div>
  );
}

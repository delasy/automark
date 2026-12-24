"use client";

import { PencilSquareIcon } from "@heroicons/react/24/outline";
import type { BillingAddressDto } from "@huglead/shared/dtos";
import { Button, cn } from "@huglead/ui";
import { BillingAddressLines } from "./BillingAddressLines";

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
      <BillingAddressLines address={address} />

      <Button className="shrink-0" color="neutral" onClick={onEdit} size="sm" variant="outline">
        <PencilSquareIcon className="size-4" />
        Edit
      </Button>
    </div>
  );
}

"use client";

import type { BillingAddressDto } from "@huglead/shared/dtos";
import { useState } from "react";
import { BillingAddressCard } from "./BillingAddressCard";
import { BillingAddressForm } from "./BillingAddressForm";

interface BillingAddressSectionProps {
  address: BillingAddressDto | null;
  organizationId: string;
}

export function BillingAddressSection({
  address,
  organizationId,
}: Readonly<BillingAddressSectionProps>) {
  const [editing, setEditing] = useState(false);

  if (address !== null && !editing) {
    return <BillingAddressCard address={address} onEdit={() => setEditing(true)} />;
  }

  return (
    <BillingAddressForm
      address={address}
      autoFocus={editing}
      key={address?.updatedAt ?? "new"}
      onCancel={address === null ? undefined : () => setEditing(false)}
      onSaved={() => setEditing(false)}
      organizationId={organizationId}
    />
  );
}

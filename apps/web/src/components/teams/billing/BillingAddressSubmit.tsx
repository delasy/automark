"use client";

import { Button } from "@automark/ui";
import { FormSubmitRow } from "../../forms/FormSubmitRow";

export type BillingAddressFormVariant = "continue" | "save";

interface BillingAddressSubmitProps {
  isDirty: boolean;
  isPending: boolean;
  isValid: boolean;
  onCancel?: () => void;
  variant: BillingAddressFormVariant;
}

export function BillingAddressSubmit({
  isDirty,
  isPending,
  isValid,
  onCancel,
  variant,
}: Readonly<BillingAddressSubmitProps>) {
  if (variant === "save") {
    return (
      <FormSubmitRow
        disabled={isPending || !isDirty}
        invalid={!isValid}
        label="Save address"
        onCancel={onCancel}
        pendingLabel="Saving…"
        submitting={isPending}
      />
    );
  }

  return (
    <Button className="w-full" disabled={isPending} softDisabled={!isValid} type="submit">
      {isPending ? "Saving…" : "Continue to payment"}
    </Button>
  );
}

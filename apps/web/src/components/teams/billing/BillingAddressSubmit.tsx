"use client";

import { Button } from "@huglead/ui";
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
    <Button
      className="mt-1.5 w-full"
      disabled={isPending}
      size="lg"
      softDisabled={!isValid}
      type="submit"
    >
      {isPending ? "Saving…" : "Continue to payment"}
    </Button>
  );
}

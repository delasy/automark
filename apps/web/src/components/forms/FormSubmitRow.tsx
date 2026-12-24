"use client";

import { Button } from "@huglead/ui";

interface FormSubmitRowProps {
  disabled: boolean;
  invalid: boolean;
  label: string;
  onCancel?: () => void;
  pendingLabel: string;
  submitting: boolean;
}

export function FormSubmitRow({
  disabled,
  invalid,
  label,
  onCancel,
  pendingLabel,
  submitting,
}: Readonly<FormSubmitRowProps>) {
  return (
    <div className="flex gap-2">
      <Button disabled={disabled} softDisabled={invalid} type="submit">
        {submitting ? pendingLabel : label}
      </Button>

      {onCancel === undefined ? null : (
        <Button
          color="neutral"
          disabled={submitting}
          onClick={onCancel}
          type="button"
          variant="outline"
        >
          Cancel
        </Button>
      )}
    </div>
  );
}

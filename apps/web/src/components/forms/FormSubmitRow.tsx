"use client";

import { Button } from "@automark/ui";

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
    <div className="flex justify-end gap-2">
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

      <Button disabled={disabled} softDisabled={invalid} type="submit">
        {submitting ? pendingLabel : label}
      </Button>
    </div>
  );
}

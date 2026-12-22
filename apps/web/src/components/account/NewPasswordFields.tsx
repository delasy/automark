"use client";

import { Button, ErrorMessage, Field, Input, Label } from "@automark/ui";
import type { FieldValues, Path, UseFormReturn } from "react-hook-form";

interface PasswordFormValues extends FieldValues {
  confirmPassword: string;
  newPassword: string;
}

interface NewPasswordFieldsProps<T extends PasswordFormValues> {
  form: UseFormReturn<T>;
  isSubmitting: boolean;
  submitLabel: string;
  submittingLabel: string;
}

export function NewPasswordFields<T extends PasswordFormValues>({
  form,
  isSubmitting,
  submitLabel,
  submittingLabel,
}: Readonly<NewPasswordFieldsProps<T>>) {
  const errors = form.formState.errors;
  const newPasswordError = errors.newPassword?.message?.toString();
  const confirmPasswordError = errors.confirmPassword?.message?.toString();

  return (
    <>
      <Field invalid={newPasswordError !== undefined}>
        <Label>New password</Label>
        <Input
          autoComplete="new-password"
          type="password"
          {...form.register("newPassword" as Path<T>)}
        />
        {newPasswordError !== undefined ? (
          <ErrorMessage match>{newPasswordError}</ErrorMessage>
        ) : null}
      </Field>

      <Field invalid={confirmPasswordError !== undefined}>
        <Label>Confirm new password</Label>
        <Input
          autoComplete="new-password"
          type="password"
          {...form.register("confirmPassword" as Path<T>)}
        />
        {confirmPasswordError !== undefined ? (
          <ErrorMessage match>{confirmPasswordError}</ErrorMessage>
        ) : null}
      </Field>

      <div className="flex justify-end">
        <Button
          color="neutral"
          disabled={isSubmitting || !form.formState.isValid}
          type="submit"
          variant="outline"
        >
          {isSubmitting ? submittingLabel : submitLabel}
        </Button>
      </div>
    </>
  );
}

"use client";

import { ErrorMessage, Field, Input, Label } from "@automark/ui";
import { useChangePassword } from "../../hooks/useChangePassword";
import { NewPasswordFields } from "./NewPasswordFields";

export function ChangePasswordForm() {
  const { form, isSubmitting, onSubmit } = useChangePassword();

  const errors = form.formState.errors;
  const currentPasswordError = errors.currentPassword?.message;

  return (
    <form className="flex flex-col gap-4" onSubmit={onSubmit}>
      <Field invalid={currentPasswordError !== undefined}>
        <Label>Current password</Label>
        <Input
          autoComplete="current-password"
          type="password"
          {...form.register("currentPassword")}
        />
        {currentPasswordError !== undefined ? (
          <ErrorMessage match>{currentPasswordError}</ErrorMessage>
        ) : null}
      </Field>

      <NewPasswordFields
        form={form}
        isSubmitting={isSubmitting}
        submitLabel="Update password"
        submittingLabel="Updating..."
      />
    </form>
  );
}

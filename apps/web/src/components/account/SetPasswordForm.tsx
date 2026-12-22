"use client";

import { useSetPassword } from "../../hooks/useSetPassword";
import { NewPasswordFields } from "./NewPasswordFields";

export function SetPasswordForm() {
  const { form, isSubmitting, onSubmit } = useSetPassword();

  return (
    <form className="flex flex-col gap-4" onSubmit={onSubmit}>
      <NewPasswordFields
        form={form}
        isSubmitting={isSubmitting}
        submitLabel="Set password"
        submittingLabel="Saving..."
      />
    </form>
  );
}

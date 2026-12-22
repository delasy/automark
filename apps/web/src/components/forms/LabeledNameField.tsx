"use client";

import { ErrorMessage, Field, Input, Label } from "@automark/ui";
import type { UseFormRegisterReturn } from "react-hook-form";

interface LabeledNameFieldProps {
  autoComplete: string;
  error?: string;
  label: string;
  registration: UseFormRegisterReturn;
}

export function LabeledNameField({
  autoComplete,
  error,
  label,
  registration,
}: Readonly<LabeledNameFieldProps>) {
  return (
    <Field invalid={error !== undefined}>
      <Label>{label}</Label>
      <Input autoComplete={autoComplete} type="text" {...registration} />
      {error !== undefined ? <ErrorMessage match>{error}</ErrorMessage> : null}
    </Field>
  );
}

"use client";

import { ErrorMessage, Field, Input, Label } from "@automark/ui";
import type { KeyboardEvent } from "react";
import type { Autosave } from "../../hooks/useAutosave";
import { AutosaveStatus } from "./AutosaveStatus";

interface AutosaveTextFieldProps {
  autoComplete: string;
  autosave: Autosave<string>;
  label: string;
}

export function AutosaveTextField({
  autoComplete,
  autosave,
  label,
}: Readonly<AutosaveTextFieldProps>) {
  const { change, error, flush, status, value } = autosave;

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      flush();
    }
  };

  return (
    <Field invalid={error !== null}>
      <div className="flex items-center justify-between gap-3">
        <Label>{label}</Label>
        <AutosaveStatus status={status} />
      </div>

      <Input
        autoComplete={autoComplete}
        onBlur={flush}
        onChange={(event) => change(event.target.value)}
        onKeyDown={handleKeyDown}
        type="text"
        value={value}
      />

      {error === null ? null : <ErrorMessage match>{error}</ErrorMessage>}
    </Field>
  );
}

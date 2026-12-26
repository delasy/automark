"use client";

import { Input, LabeledField } from "@huglead/ui";
import { useId, useRef, type KeyboardEvent } from "react";
import type { Autosave } from "../../hooks/useAutosave";
import { AutosaveRetry } from "./AutosaveRetry";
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
  const { change, error, flush, leave, status, value } = autosave;
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      flush();
    }
  };

  return (
    <div onBlur={leave}>
      <LabeledField
        error={error ?? undefined}
        errorAction={<AutosaveRetry autosave={autosave} fieldRef={inputRef} />}
        htmlFor={id}
        label={label}
        status={<AutosaveStatus status={status} />}
      >
        <Input
          autoComplete={autoComplete}
          id={id}
          onChange={(event) => change(event.target.value)}
          onKeyDown={handleKeyDown}
          ref={inputRef}
          type="text"
          value={value}
        />
      </LabeledField>
    </div>
  );
}

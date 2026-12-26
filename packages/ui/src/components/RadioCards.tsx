"use client";

import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { useId, type ReactNode } from "react";
import { cn } from "../utils.js";
import { Field, FieldError, Label, labelStyles, RequiredMark } from "./Field.js";

export interface RadioCardOption {
  description: string;
  label: string;
  value: string;
}

export interface RadioCardsProps {
  className?: string;
  error?: string;
  errorAction?: ReactNode;
  label: ReactNode;
  onValueChange: (value: string) => void;
  options: readonly RadioCardOption[];
  required?: boolean;
  status?: ReactNode;
  value: string;
}

export function RadioCards({
  className,
  error,
  errorAction,
  label,
  onValueChange,
  options,
  required = false,
  status,
  value,
}: Readonly<RadioCardsProps>) {
  const id = useId();

  return (
    <Field invalid={error !== undefined}>
      <div className="flex items-center justify-between gap-3">
        <div className={labelStyles}>
          <Label nativeLabel={false} render={<span />}>
            {label}
          </Label>
          {required ? <RequiredMark /> : null}
        </div>
        {status}
      </div>
      <RadioGroup
        aria-required={required}
        className={cn("grid gap-2.5", className)}
        onValueChange={(next: string) => onValueChange(next)}
        value={value}
      >
        {options.map((option) => (
          <Radio.Root
            aria-describedby={`${id}-${option.value}-description`}
            aria-labelledby={`${id}-${option.value}-label`}
            className={cn(
              "group/radio flex cursor-pointer items-start gap-2.75 rounded-control bg-bg-control",
              "px-3.5 py-3 ring ring-border-strong hover:ring-control-line",
              "transition-[background-color,box-shadow] duration-150 ease-quick",
              "data-checked:bg-accent-wash data-checked:ring-[1.5px] data-checked:ring-accent",
              "data-invalid:ring-danger",
              "data-disabled:cursor-not-allowed not-data-checked:data-disabled:bg-bg-elevated",
              "not-data-checked:data-disabled:hover:ring-border-strong",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
            )}
            key={option.value}
            value={option.value}
          >
            <span
              className={cn(
                "mt-px grid size-4.5 shrink-0 place-items-center rounded-full bg-bg",
                "ring-[1.5px] ring-control-line",
                "group-data-checked/radio:bg-accent group-data-checked/radio:ring-0",
              )}
            >
              <span className="size-1.75 rounded-full bg-accent-fg not-group-data-checked/radio:hidden" />
            </span>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span
                className="text-sm/5 font-medium text-fg group-data-disabled/radio:text-fg-muted"
                id={`${id}-${option.value}-label`}
              >
                {option.label}
              </span>
              <span
                className="text-dense/4.5 text-fg-muted"
                id={`${id}-${option.value}-description`}
              >
                {option.description}
              </span>
            </span>
          </Radio.Root>
        ))}
      </RadioGroup>
      <FieldError action={errorAction}>{error}</FieldError>
    </Field>
  );
}

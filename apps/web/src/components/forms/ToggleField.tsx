"use client";

import { ToggleChip } from "@huglead/ui";
import type { ReactNode } from "react";
import { toggledChoice } from "../../lib/choices";
import { LabeledGroup } from "./LabeledGroup";

interface ToggleFieldProps<Choice extends string> {
  allLabel: string;
  chosen: readonly Choice[];
  label: ReactNode;
  labelOf?: (choice: Choice) => string;
  onChange: (chosen: Choice[]) => void;
  options: readonly Choice[];
}

export function ToggleField<Choice extends string>({
  allLabel,
  chosen,
  label,
  labelOf,
  onChange,
  options,
}: Readonly<ToggleFieldProps<Choice>>) {
  const pressed = new Set(chosen);

  return (
    <LabeledGroup label={label}>
      <div className="flex flex-wrap gap-2">
        <ToggleChip onClick={() => onChange([])} pressed={chosen.length === 0}>
          {allLabel}
        </ToggleChip>
        {options.map((option) => (
          <ToggleChip
            key={option}
            onClick={() => onChange(toggledChoice(options, chosen, option))}
            pressed={pressed.has(option)}
          >
            {labelOf?.(option) ?? option}
          </ToggleChip>
        ))}
      </div>
    </LabeledGroup>
  );
}

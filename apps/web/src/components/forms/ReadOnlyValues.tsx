import { cn, Text } from "@huglead/ui";
import type { ReactNode } from "react";
import { LabeledGroup } from "./LabeledGroup";

interface ReadOnlyValuesProps {
  emptyText?: string;
  label: ReactNode;
  values: readonly string[];
}

export function ReadOnlyValues({ emptyText, label, values }: Readonly<ReadOnlyValuesProps>) {
  return (
    <LabeledGroup label={label}>
      {values.length === 0 ? (
        <Text className="text-fg-muted">{emptyText}</Text>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {values.map((value) => (
            <li
              className={cn(
                "max-w-full min-w-0 rounded-control-sm bg-bg-chip px-3 py-1.5",
                "text-sm/5 font-medium wrap-anywhere text-fg-soft",
              )}
              key={value}
            >
              {value}
            </li>
          ))}
        </ul>
      )}
    </LabeledGroup>
  );
}

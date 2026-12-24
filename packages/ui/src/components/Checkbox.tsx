"use client";

import { Checkbox as BaseCheckbox } from "@base-ui/react/checkbox";
import { CheckIcon, MinusIcon } from "@heroicons/react/24/outline";
import type { ComponentProps } from "react";
import { cn, touchTarget } from "../utils.js";
import {
  checkboxStyles,
  minusDrawBase,
  TICK_STROKE_WIDTH,
  tickDrawBase,
  tickDrawnWhenChecked,
} from "./checkbox-styles.js";

export interface CheckboxProps extends Omit<
  ComponentProps<typeof BaseCheckbox.Root>,
  "children" | "className"
> {
  className?: string;
}

export function Checkbox({ className, indeterminate = false, ...props }: Readonly<CheckboxProps>) {
  return (
    <BaseCheckbox.Root
      className={cn(
        checkboxStyles,
        "size-4.5 cursor-pointer",
        touchTarget,
        "data-disabled:cursor-not-allowed data-disabled:opacity-45",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        className,
      )}
      indeterminate={indeterminate}
      {...props}
    >
      <CheckIcon
        className={cn(tickDrawBase, "size-3", indeterminate ? "" : tickDrawnWhenChecked)}
        strokeWidth={TICK_STROKE_WIDTH}
      />
      <MinusIcon
        className={cn(
          minusDrawBase,
          "size-3",
          indeterminate ? "group-data-indeterminate/checkbox:[&_path]:[stroke-dashoffset:0]" : "",
        )}
        strokeWidth={TICK_STROKE_WIDTH}
      />
    </BaseCheckbox.Root>
  );
}

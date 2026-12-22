import { Select as BaseSelect } from "@base-ui/react/select";
import { CheckIcon, ChevronUpDownIcon } from "@heroicons/react/24/outline";
import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { cn } from "../utils.js";
import { Chip } from "./Chip.js";

type SelectSize = "sm" | "md";

export interface SelectOption {
  badge?: string;
  description?: string;
  disabled?: boolean;
  hint?: string;
  label: string;
  leading?: ReactNode;
  value: string;
}

export interface SelectProps {
  alignItemWithTrigger?: boolean;
  "aria-label"?: string;
  children?: ReactNode;
  className?: string;
  defaultValue?: string;
  disabled?: boolean;
  id?: string;
  name?: string;
  onValueChange?: (value: string | null) => void;
  options: SelectOption[];
  placeholder?: string;
  positionerClassName?: string;
  required?: boolean;
  size?: SelectSize;
  value?: string | null;
}

const sizeStyles: Record<SelectSize, string> = {
  md: cn("h-9 pr-2 pl-3 text-sm"),
  sm: cn("h-8 pr-1.5 pl-2.5 text-dense"),
};

interface SelectTriggerValueProps {
  options: SelectOption[];
  placeholder?: string;
}

function SelectTriggerValue({ options, placeholder }: Readonly<SelectTriggerValueProps>) {
  if (!options.some((option) => option.leading !== undefined || option.badge !== undefined)) {
    return <BaseSelect.Value placeholder={placeholder} />;
  }

  return (
    <BaseSelect.Value className="flex min-w-0 items-center gap-1.5">
      {(selected: unknown) => {
        const option = options.find((candidate) => candidate.value === selected);

        return option === undefined ? (
          placeholder
        ) : (
          <>
            {option.leading}
            <span className="truncate">{option.label}</span>
            {option.badge === undefined ? null : <Chip color="accent">{option.badge}</Chip>}
          </>
        );
      }}
    </BaseSelect.Value>
  );
}

export function Select({
  alignItemWithTrigger = false,
  "aria-label": ariaLabel,
  className,
  defaultValue,
  disabled,
  id,
  name,
  onValueChange,
  options,
  placeholder,
  positionerClassName,
  required,
  size = "md",
  value,
}: Readonly<SelectProps>) {
  return (
    <BaseSelect.Root
      items={options}
      value={value}
      defaultValue={defaultValue}
      onValueChange={(v) => onValueChange?.(v)}
      id={id}
      name={name}
      disabled={disabled}
      required={required}
    >
      <BaseSelect.Trigger
        aria-label={ariaLabel}
        className={cn(
          "inline-flex w-full cursor-pointer items-center justify-between gap-2 rounded-md",
          "bg-bg-control text-fg inset-ring inset-ring-border-strong outline-none",
          "transition-[background-color,box-shadow,opacity] duration-150 ease-quick",
          "hover:bg-bg-control-hover data-popup-open:bg-bg-control-hover",
          "focus-visible:shadow-focus focus-visible:inset-ring-accent",
          "disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-bg-control",
          "data-invalid:inset-ring-danger data-invalid:focus-visible:shadow-focus-danger",
          sizeStyles[size],
          className,
        )}
      >
        <SelectTriggerValue options={options} placeholder={placeholder} />
        <BaseSelect.Icon className="flex shrink-0">
          <ChevronUpDownIcon className="size-4 text-fg-subtle" />
        </BaseSelect.Icon>
      </BaseSelect.Trigger>
      <BaseSelect.Portal>
        <BaseSelect.Positioner
          alignItemWithTrigger={alignItemWithTrigger}
          className={cn("z-200", positionerClassName)}
          sideOffset={8}
        >
          <BaseSelect.Popup
            className={cn(
              "z-200 max-h-72 min-w-(--anchor-width) overflow-y-auto rounded-card",
              "bg-bg-popover p-1 shadow-popover outline-none",
              "origin-(--transform-origin) transition-[opacity,scale,translate]",
              "duration-160 ease-quick",
              "data-starting-style:scale-97 data-starting-style:opacity-0",
              "data-[side=bottom]:data-starting-style:-translate-y-1",
              "data-[side=top]:data-starting-style:translate-y-1",
              "data-ending-style:scale-98 data-ending-style:opacity-0",
              "data-ending-style:duration-110",
            )}
          >
            {options.map((option) => (
              <BaseSelect.Item
                key={option.value}
                value={option.value}
                disabled={option.disabled}
                className={cn(
                  "flex min-h-8 cursor-default items-center justify-between gap-2 rounded-md",
                  "px-2 py-1.5 text-sm/5 text-fg outline-none select-none",
                  "transition-colors duration-150 ease-quick",
                  "data-disabled:pointer-events-none data-disabled:text-fg-faint",
                  "data-highlighted:bg-bg-popover-hover",
                )}
              >
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex min-w-0 items-center gap-2">
                    {option.leading}
                    <BaseSelect.ItemText>{option.label}</BaseSelect.ItemText>
                    {option.badge === undefined ? null : <Chip color="accent">{option.badge}</Chip>}
                  </span>
                  {option.description === undefined ? null : (
                    <span className="w-0 min-w-full text-xs/4 text-fg-muted">
                      {option.description}
                    </span>
                  )}
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  {option.hint === undefined ? null : (
                    <span className="font-mono text-xs text-fg-muted">{option.hint}</span>
                  )}
                  <BaseSelect.ItemIndicator className="flex">
                    <CheckIcon className="size-4 text-accent-ink" />
                  </BaseSelect.ItemIndicator>
                </span>
              </BaseSelect.Item>
            ))}
          </BaseSelect.Popup>
        </BaseSelect.Positioner>
      </BaseSelect.Portal>
    </BaseSelect.Root>
  );
}

export type SelectRootProps = ComponentPropsWithoutRef<typeof BaseSelect.Root>;
export const SelectRoot = BaseSelect.Root;
export const SelectTrigger = BaseSelect.Trigger;
export const SelectValue = BaseSelect.Value;
export const SelectIcon = BaseSelect.Icon;
export const SelectPortal = BaseSelect.Portal;
export const SelectPositioner = BaseSelect.Positioner;
export const SelectPopup = BaseSelect.Popup;
export const SelectItem = BaseSelect.Item;
export const SelectItemText = BaseSelect.ItemText;
export const SelectItemIndicator = BaseSelect.ItemIndicator;

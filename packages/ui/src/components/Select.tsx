import { Select as BaseSelect } from "@base-ui/react/select";
import { CheckIcon, ChevronDownIcon, ChevronUpDownIcon } from "@heroicons/react/24/outline";
import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { cn } from "../utils.js";
import { Chip } from "./Chip.js";

type SelectSize = "sm" | "md" | "roomy";
type SelectVariant = "box" | "row";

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
  variant?: SelectVariant;
}

const sizeStyles: Record<SelectSize, string> = {
  md: cn("h-10 rounded-control text-sm max-sm:h-11 max-sm:text-row"),
  roomy: cn("h-10.5 rounded-control text-row max-sm:h-11"),
  sm: cn("h-8.5 rounded-control-sm text-sm"),
};

const variantStyles: Record<SelectVariant, string> = {
  box: cn(
    "w-full gap-2 bg-bg-control pr-2.5 pl-3 text-fg ring ring-border-strong",
    "hover:ring-control-line disabled:hover:ring-border-strong",
  ),
  row: cn(
    "gap-0.75 rounded-chip font-medium text-fg-soft hover:text-fg",
    "md:w-full md:gap-2 md:rounded-control-sm md:bg-bg-control md:pr-2.5 md:pl-3 md:font-normal",
    "md:text-fg md:ring md:ring-border-strong md:hover:ring-control-line",
    "md:disabled:hover:ring-border-strong",
    "md:focus-visible:ring-2 md:focus-visible:ring-accent",
    "md:data-popup-open:ring-2 md:data-popup-open:ring-accent",
  ),
};

interface SelectTriggerIconProps {
  variant: SelectVariant;
}

function SelectTriggerIcon({ variant }: Readonly<SelectTriggerIconProps>) {
  return variant === "row" ? (
    <>
      <ChevronDownIcon className="size-3.5 text-fg-muted md:hidden" />
      <ChevronUpDownIcon className="size-4 text-fg-muted max-md:hidden" />
    </>
  ) : (
    <ChevronUpDownIcon className="size-4 text-fg-muted" />
  );
}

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
  variant = "box",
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
          "inline-flex cursor-pointer items-center justify-between outline-none",
          "transition-[background-color,box-shadow,opacity] duration-150 ease-quick",
          sizeStyles[size],
          variantStyles[variant],
          "focus-visible:ring-2 focus-visible:ring-accent",
          "data-popup-open:ring-2 data-popup-open:ring-accent",
          "disabled:cursor-not-allowed disabled:opacity-60",
          "data-invalid:ring-danger",
          className,
        )}
      >
        <SelectTriggerValue options={options} placeholder={placeholder} />
        <BaseSelect.Icon className="flex shrink-0">
          <SelectTriggerIcon variant={variant} />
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
              "z-200 flex max-h-72 min-w-(--anchor-width) flex-col gap-px overflow-y-auto",
              "rounded-menu bg-bg-popover p-1.5 shadow-popover outline-none",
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
                  "flex min-h-9 shrink-0 cursor-default items-center justify-between gap-2.5",
                  "rounded-control-sm px-2.5 py-2 text-sm/5 text-fg outline-none select-none",
                  "pointer-coarse:min-h-11",
                  "transition-colors duration-150 ease-quick",
                  "data-disabled:pointer-events-none data-disabled:text-fg-faint",
                  "data-highlighted:bg-bg-popover-hover",
                  "data-selected:bg-accent-wash data-selected:font-medium",
                )}
              >
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex min-w-0 items-center gap-2">
                    {option.leading}
                    <BaseSelect.ItemText>{option.label}</BaseSelect.ItemText>
                    {option.badge === undefined ? null : <Chip color="accent">{option.badge}</Chip>}
                  </span>
                  {option.description === undefined ? null : (
                    <span className="w-0 min-w-full text-dense/4.5 font-normal text-fg-muted">
                      {option.description}
                    </span>
                  )}
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  {option.hint === undefined ? null : (
                    <span className="text-dense font-normal text-fg-muted">{option.hint}</span>
                  )}
                  <BaseSelect.ItemIndicator className="flex">
                    <CheckIcon className="size-4 text-accent" />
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

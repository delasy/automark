import { Field } from "@base-ui/react/field";
import { type ComponentPropsWithoutRef, type Ref } from "react";
import { cn } from "../utils.js";
import { fieldStyles } from "./input-styles.js";

type TextareaSize = "sm" | "md";

type TextareaVariant = "outline" | "bare";

export type TextareaProps = Omit<
  ComponentPropsWithoutRef<typeof Field.Control>,
  "render" | "size"
> & {
  ref?: Ref<HTMLTextAreaElement>;
  rows?: number;
  size?: TextareaSize;
  variant?: TextareaVariant;
};

const boxStyles: Record<TextareaSize, string> = {
  md: cn("min-h-22 px-3 py-2"),
  sm: cn("min-h-14 px-2.5 py-1.5"),
};

const textStyles: Record<TextareaSize, string> = {
  md: cn("text-sm/5"),
  sm: cn("text-dense/5"),
};

const bareStyles = cn(
  "block w-full bg-transparent text-fg outline-none placeholder:text-fg-subtle",
  "disabled:cursor-not-allowed disabled:text-fg-muted",
);

export function Textarea({
  className,
  ref,
  rows = 4,
  size = "md",
  variant = "outline",
  ...props
}: Readonly<TextareaProps>) {
  return (
    <Field.Control
      ref={ref}
      className={cn(
        variant === "outline" ? cn(fieldStyles, boxStyles[size]) : bareStyles,
        "resize-none transition-[box-shadow,background-color,color,height]",
        textStyles[size],
        className,
      )}
      render={<textarea rows={rows} />}
      {...props}
    />
  );
}

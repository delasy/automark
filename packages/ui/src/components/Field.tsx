import { Field as BaseField } from "@base-ui/react/field";
import { Fieldset as BaseFieldset } from "@base-ui/react/fieldset";
import type { ComponentPropsWithoutRef } from "react";
import { cn } from "../utils.js";

export function Field({ className, ...props }: ComponentPropsWithoutRef<typeof BaseField.Root>) {
  return <BaseField.Root className={cn("flex flex-col gap-1.75", className)} {...props} />;
}

export const labelStyles = cn("text-label/5 font-medium text-fg-soft");

export function Label({ className, ...props }: ComponentPropsWithoutRef<typeof BaseField.Label>) {
  return <BaseField.Label className={cn(labelStyles, className)} {...props} />;
}

export function Description({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof BaseField.Description>) {
  return (
    <BaseField.Description className={cn("text-dense/4.5 text-fg-muted", className)} {...props} />
  );
}

export function ErrorMessage({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof BaseField.Error>) {
  return (
    <BaseField.Error
      className={cn("animate-swap-in text-dense/4.5 text-danger", className)}
      {...props}
    />
  );
}

export function Fieldset({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof BaseFieldset.Root>) {
  return (
    <BaseFieldset.Root
      className={cn("flex flex-col gap-4 rounded-card p-4 inset-ring inset-ring-border", className)}
      {...props}
    />
  );
}

export function Legend({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof BaseFieldset.Legend>) {
  return (
    <BaseFieldset.Legend
      className={cn("text-base/6 font-semibold tracking-snug text-fg", className)}
      {...props}
    />
  );
}

export function FieldGroup({ className, ...props }: ComponentPropsWithoutRef<"div">) {
  return <div className={cn("flex flex-col gap-4", className)} {...props} />;
}

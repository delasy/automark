import { Field as BaseField } from "@base-ui/react/field";
import { Fieldset as BaseFieldset } from "@base-ui/react/fieldset";
import { ExclamationCircleIcon } from "@heroicons/react/24/outline";
import type { ComponentPropsWithoutRef } from "react";
import { cn } from "../utils.js";

export function Field({ className, ...props }: ComponentPropsWithoutRef<typeof BaseField.Root>) {
  return <BaseField.Root className={cn("flex flex-col gap-2", className)} {...props} />;
}

export const labelStyles = cn("text-dense/4 font-medium text-fg");

export function Label({ className, ...props }: ComponentPropsWithoutRef<typeof BaseField.Label>) {
  return <BaseField.Label className={cn(labelStyles, className)} {...props} />;
}

export function Description({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof BaseField.Description>) {
  return <BaseField.Description className={cn("text-xs/4 text-fg-muted", className)} {...props} />;
}

export function ErrorMessage({
  children,
  className,
  ...props
}: ComponentPropsWithoutRef<typeof BaseField.Error>) {
  return (
    <BaseField.Error
      className={cn(
        "flex animate-swap-in items-start gap-1.5 text-xs/4 text-danger-ink",
        className,
      )}
      {...props}
    >
      {children === undefined ? undefined : (
        <>
          <ExclamationCircleIcon aria-hidden="true" className="mt-px size-3.5 shrink-0" />
          <span className="min-w-0">{children}</span>
        </>
      )}
    </BaseField.Error>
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

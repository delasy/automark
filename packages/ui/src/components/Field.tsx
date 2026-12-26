import { Field as BaseField } from "@base-ui/react/field";
import { Fieldset as BaseFieldset } from "@base-ui/react/fieldset";
import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { cn } from "../utils.js";

export function Field({ className, ...props }: ComponentPropsWithoutRef<typeof BaseField.Root>) {
  return <BaseField.Root className={cn("flex flex-col gap-1.75", className)} {...props} />;
}

export const labelStyles = cn("text-label/5 font-medium text-fg-soft");

export function Label({ className, ...props }: ComponentPropsWithoutRef<typeof BaseField.Label>) {
  return <BaseField.Label className={cn(labelStyles, className)} {...props} />;
}

// Stands beside the label, so the field's name stays the label alone.
export function RequiredMark() {
  return (
    <span aria-hidden="true" className="ml-1 text-danger">
      *
    </span>
  );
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

interface FieldErrorProps {
  action?: ReactNode;
  children: string | undefined;
  id?: string;
}

export function FieldError({ action, children, id }: Readonly<FieldErrorProps>) {
  if (children === undefined) {
    return null;
  }

  const message = (
    <ErrorMessage id={id} match>
      {children}
    </ErrorMessage>
  );

  return action === undefined ? (
    message
  ) : (
    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
      {message}
      {action}
    </div>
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

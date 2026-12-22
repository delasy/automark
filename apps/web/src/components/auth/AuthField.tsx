import { cn, PlainInput, type PlainInputProps } from "@automark/ui";

export interface AuthFieldProps extends Omit<PlainInputProps, "size"> {
  error?: string;
  label: string;
}

export function AuthField({ className, error, label, ...inputProps }: Readonly<AuthFieldProps>) {
  const invalid = Boolean(error);

  return (
    <label className="flex flex-col gap-1.5">
      <span className="font-mono text-xs tracking-label text-fg-muted uppercase">{label}</span>

      <PlainInput
        aria-invalid={invalid}
        className={cn(
          "data-quiet-focus:not-aria-invalid:focus:shadow-none",
          "data-quiet-focus:not-aria-invalid:focus:inset-ring-border-strong",
          className,
        )}
        size="lg"
        {...inputProps}
      />

      {invalid ? <span className="text-xs text-danger-ink">{error}</span> : null}
    </label>
  );
}

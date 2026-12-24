import { cn, PlainInput, type PlainInputProps } from "@huglead/ui";

export interface AuthFieldProps extends Omit<PlainInputProps, "size"> {
  error?: string;
  label: string;
}

export function AuthField({ className, error, label, ...inputProps }: Readonly<AuthFieldProps>) {
  const invalid = Boolean(error);

  return (
    <label className="flex flex-col gap-1.75">
      <span className="text-label/5 font-medium text-fg-soft">{label}</span>

      <PlainInput
        aria-invalid={invalid}
        className={cn(
          "data-quiet-focus:not-aria-invalid:focus:ring",
          "data-quiet-focus:not-aria-invalid:focus:ring-border-strong",
          className,
        )}
        size="lg"
        {...inputProps}
      />

      {invalid ? <span className="text-dense/4.5 text-danger">{error}</span> : null}
    </label>
  );
}

import { AuthField, type AuthFieldProps } from "./AuthField";

interface AuthEmailFieldProps extends Omit<AuthFieldProps, "label"> {
  label?: string;
}

export function AuthEmailField({
  error,
  label = "email",
  ...inputProps
}: Readonly<AuthEmailFieldProps>) {
  return (
    <AuthField
      autoComplete="email"
      error={error}
      label={label}
      placeholder="you@company.com"
      type="email"
      {...inputProps}
    />
  );
}

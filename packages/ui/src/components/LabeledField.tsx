import type { ReactNode } from "react";
import { ErrorMessage, Field, labelStyles } from "./Field.js";

interface LabeledFieldProps {
  children: ReactNode;
  error?: string;
  errorId?: string;
  htmlFor: string;
  label: ReactNode;
  status?: ReactNode;
}

export function LabeledField({
  children,
  error,
  errorId,
  htmlFor,
  label,
  status,
}: Readonly<LabeledFieldProps>) {
  const labelNode = (
    <label className={labelStyles} htmlFor={htmlFor}>
      {label}
    </label>
  );

  return (
    <Field invalid={error !== undefined}>
      {status === undefined ? (
        labelNode
      ) : (
        <div className="flex items-center justify-between gap-3">
          {labelNode}
          {status}
        </div>
      )}
      {children}
      {error !== undefined ? (
        <ErrorMessage id={errorId} match>
          {error}
        </ErrorMessage>
      ) : null}
    </Field>
  );
}

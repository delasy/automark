import type { ReactNode } from "react";
import { ErrorMessage, Field, labelStyles, RequiredMark } from "./Field.js";

interface LabeledFieldProps {
  children: ReactNode;
  error?: string;
  errorId?: string;
  htmlFor: string;
  label: ReactNode;
  required?: boolean;
  status?: ReactNode;
}

export function LabeledField({
  children,
  error,
  errorId,
  htmlFor,
  label,
  required = false,
  status,
}: Readonly<LabeledFieldProps>) {
  const labelNode = (
    <div className={labelStyles}>
      <label htmlFor={htmlFor}>{label}</label>
      {required ? <RequiredMark /> : null}
    </div>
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

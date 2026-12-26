import type { ReactNode } from "react";
import { Field, FieldError, labelStyles, RequiredMark } from "./Field.js";

interface LabeledFieldProps {
  children: ReactNode;
  error?: string;
  errorAction?: ReactNode;
  errorId?: string;
  htmlFor: string;
  info?: ReactNode;
  label: ReactNode;
  required?: boolean;
  status?: ReactNode;
}

export function LabeledField({
  children,
  error,
  errorAction,
  errorId,
  htmlFor,
  info,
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
      {info === undefined && status === undefined ? (
        labelNode
      ) : (
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-1.5">
            {labelNode}
            {info}
          </div>
          {status}
        </div>
      )}
      {children}
      <FieldError action={errorAction} id={errorId}>
        {error}
      </FieldError>
    </Field>
  );
}

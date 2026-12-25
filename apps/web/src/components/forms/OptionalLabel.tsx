import type { ReactNode } from "react";

interface OptionalLabelProps {
  children: ReactNode;
}

export function OptionalLabel({ children }: Readonly<OptionalLabelProps>) {
  return (
    <>
      {children} <span className="ml-0.5 text-dense/none font-normal text-fg-muted">Optional</span>
    </>
  );
}

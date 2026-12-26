import { Text } from "@huglead/ui";
import type { ReactNode } from "react";

interface LandingFieldProps {
  children: ReactNode;
  className?: string;
  label: string;
}

export function LandingField({ children, className, label }: Readonly<LandingFieldProps>) {
  return (
    <div className={className}>
      <Text className="text-sm/5 text-landing-fg-muted">{label}</Text>
      {children}
    </div>
  );
}

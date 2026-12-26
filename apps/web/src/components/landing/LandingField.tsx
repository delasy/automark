import { Text } from "@huglead/ui";
import type { ReactNode } from "react";

interface LandingFieldProps {
  children: ReactNode;
  label: string;
}

export function LandingField({ children, label }: Readonly<LandingFieldProps>) {
  return (
    <div>
      <Text className="text-sm/5 text-landing-fg-muted">{label}</Text>
      {children}
    </div>
  );
}

import { Heading, Text } from "@huglead/ui";
import type { ReactNode } from "react";

interface AuthHeadingProps {
  level?: 1 | 3;
  subtitle?: ReactNode;
  title: ReactNode;
}

export function AuthHeading({ level = 1, subtitle, title }: Readonly<AuthHeadingProps>) {
  return (
    <div className="mb-6 wrap-anywhere last:mb-0">
      <Heading className="text-heading-24 tracking-title text-pretty" level={level}>
        {title}
      </Heading>
      {subtitle !== undefined ? (
        <Text className="mt-1.5 text-card/5.5 text-pretty text-fg-muted">{subtitle}</Text>
      ) : null}
    </div>
  );
}

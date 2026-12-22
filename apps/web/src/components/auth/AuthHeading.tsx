import { Heading, Text } from "@automark/ui";
import type { ReactNode } from "react";

interface AuthHeadingProps {
  subtitle?: ReactNode;
  title: string;
}

export function AuthHeading({ subtitle, title }: Readonly<AuthHeadingProps>) {
  return (
    <div>
      <Heading className="text-2xl/8" level={1}>
        {title}
      </Heading>

      {subtitle !== undefined ? (
        <Text className="m-0 mt-1.5 text-sm text-pretty text-fg-muted">{subtitle}</Text>
      ) : null}
    </div>
  );
}

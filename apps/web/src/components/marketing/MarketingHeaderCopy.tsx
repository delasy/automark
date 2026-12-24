import { cn, Heading, Text } from "@huglead/ui";
import type { ReactNode } from "react";
import { marketingEyebrowClassName, marketingHeadingClassName } from "./marketing-type.constant";

interface MarketingHeaderCopyProps {
  actions?: ReactNode;
  eyebrow?: string;
  heading: string;
  headingClassName?: string;
  intro?: ReactNode;
  introClassName?: string;
}

export function MarketingHeaderCopy({
  actions,
  eyebrow,
  heading,
  headingClassName,
  intro,
  introClassName,
}: Readonly<MarketingHeaderCopyProps>) {
  return (
    <div className="flex min-w-0 flex-col">
      {eyebrow === undefined ? null : (
        <Text className={cn(marketingEyebrowClassName, "mb-4")}>{eyebrow}</Text>
      )}

      <Heading
        className={cn(
          marketingHeadingClassName(40, 48),
          "max-w-3xl text-balance",
          headingClassName,
        )}
        level={1}
      >
        {heading}
      </Heading>

      {intro === undefined ? null : (
        <Text className={cn("mt-4 max-w-2xl text-lg/7 text-pretty text-fg-muted", introClassName)}>
          {intro}
        </Text>
      )}

      {actions === undefined ? null : (
        <div className="mt-8 flex flex-wrap items-center gap-3">{actions}</div>
      )}
    </div>
  );
}

import { cn, Heading, Text } from "@huglead/ui";
import type { ReactNode } from "react";
import { marketingHeadingClassName } from "./marketing/marketing-type.constant";

interface PageMessageProps {
  actions: ReactNode;
  children: ReactNode;
  heading: string;
  picture: ReactNode;
}

export function PageMessage({ actions, children, heading, picture }: Readonly<PageMessageProps>) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center pt-6 pb-12 text-center">
      {picture}

      <Heading className={cn(marketingHeadingClassName(28, 44), "mt-6.5 text-balance")} level={1}>
        {heading}
      </Heading>

      <Text className="mt-3.5 max-w-140 text-lead/6.5 text-pretty text-fg-soft">{children}</Text>

      <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5">{actions}</div>
    </div>
  );
}

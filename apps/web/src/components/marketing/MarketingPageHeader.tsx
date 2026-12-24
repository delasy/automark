import { cn, Heading, Text } from "@huglead/ui";
import type { MarketingPageCopy } from "../../content/marketing-copy";
import { marketingHeadingClassName } from "./marketing-type.constant";

interface MarketingPageHeaderProps {
  centered?: boolean;
  copy: MarketingPageCopy;
}

export function MarketingPageHeader({
  centered = false,
  copy,
}: Readonly<MarketingPageHeaderProps>) {
  return (
    <header className={cn("flex flex-col", centered ? "items-center text-center" : "")}>
      <Heading
        className={cn(
          marketingHeadingClassName(36, centered ? 54 : 46),
          centered ? "text-balance" : "max-w-150",
        )}
        level={1}
      >
        {copy.heading}
      </Heading>

      {copy.intro === undefined ? null : (
        <Text
          className={cn(
            "mt-2.5 text-base/6 tracking-snug text-fg-soft md:mt-3.5 md:text-lg/6.75",
            centered ? "text-balance" : "text-pretty",
          )}
        >
          {copy.intro}
        </Text>
      )}
    </header>
  );
}

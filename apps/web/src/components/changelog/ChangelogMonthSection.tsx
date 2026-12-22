import type { ChangelogItem } from "@automark/shared/changelog";
import { cn, Heading } from "@automark/ui";
import { MarketingPageBlock } from "../marketing/MarketingPageBlock";
import { marketingEyebrowClassName } from "../marketing/marketing-type.constant";
import { ChangelogEntry } from "./ChangelogEntry";

export interface ChangelogMonthGroup {
  items: ChangelogItem[];
  label: string;
}

interface ChangelogMonthSectionProps {
  group: ChangelogMonthGroup;
}

export function ChangelogMonthSection({ group }: Readonly<ChangelogMonthSectionProps>) {
  return (
    <MarketingPageBlock>
      <Heading className={cn(marketingEyebrowClassName, "mb-8")} level={2}>
        {group.label}
      </Heading>

      {group.items.map((item) => (
        <ChangelogEntry item={item} key={item.id} />
      ))}
    </MarketingPageBlock>
  );
}

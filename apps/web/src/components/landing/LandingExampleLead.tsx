import { Chip, cn, Heading, Text } from "@huglead/ui";
import { LANDING_EXAMPLE } from "../../content/marketing-copy";
import { marketingSurfaceClassName } from "../marketing/marketing-surface.constant";
import { marketingHeadingClassName } from "../marketing/marketing-type.constant";
import { MarketingSplitBlock } from "../marketing/MarketingSplitBlock";

interface LeadFactProps {
  label: string;
  value: string;
}

function LeadFact({ label, value }: Readonly<LeadFactProps>) {
  return (
    <div className="grid gap-x-4 gap-y-1 sm:grid-cols-5">
      <dt className="text-sm/6 text-fg-muted">{label}</dt>
      <dd className="text-base/6 text-pretty text-fg sm:col-span-4">{value}</dd>
    </div>
  );
}

export function LandingExampleLead() {
  const { company, heading, label, message, person, post, role, source, whyNow } = LANDING_EXAMPLE;

  return (
    <MarketingSplitBlock id="example-lead" name={heading}>
      <article className={cn(marketingSurfaceClassName, "flex flex-col gap-6 p-5 sm:p-6")}>
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <Heading className={marketingHeadingClassName(20)} level={3}>
              {person}
            </Heading>
            <Text className="mt-1 text-fg-muted">
              {role}, {company}
            </Text>
          </div>
          <Chip>{label}</Chip>
        </div>

        <blockquote className="text-xl/7 font-medium tracking-snug text-pretty text-fg">
          “{post}”
        </blockquote>

        <dl className="flex flex-col gap-4 border-t border-border pt-6">
          <LeadFact label="Found" value={source} />
          <LeadFact label="Why now" value={whyNow} />
          <LeadFact label="Message" value={message} />
        </dl>
      </article>
    </MarketingSplitBlock>
  );
}

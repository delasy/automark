import { Heading, Text } from "@huglead/ui";
import { LANDING_STEPS, LANDING_STEPS_HEADING } from "../../content/marketing-copy";
import { MarketingSplitBlock } from "../marketing/MarketingSplitBlock";

export function LandingSteps() {
  return (
    <MarketingSplitBlock id="how-it-works" name={LANDING_STEPS_HEADING}>
      <ol className="flex flex-col gap-6">
        {LANDING_STEPS.map(({ detail, title }, index) => (
          <li className="flex items-baseline gap-4" key={title}>
            <span aria-hidden="true" className="text-base/6 font-medium text-fg-soft">
              {index + 1}
            </span>
            <div className="flex min-w-0 flex-col gap-1">
              <Heading level={3}>{title}</Heading>
              <Text className="text-base/6 text-fg-soft">{detail}</Text>
            </div>
          </li>
        ))}
      </ol>
    </MarketingSplitBlock>
  );
}

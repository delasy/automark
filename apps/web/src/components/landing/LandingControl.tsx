import { Strong, Text } from "@huglead/ui";
import { LANDING_CONTROL } from "../../content/marketing-copy";
import { MarketingSplitBlock } from "../marketing/MarketingSplitBlock";

export function LandingControl() {
  return (
    <MarketingSplitBlock id="you-stay-in-control" name={LANDING_CONTROL.heading}>
      <Text className="max-w-xl text-lg/7 text-pretty text-fg-muted">
        <Strong>{LANDING_CONTROL.promise}</Strong> {LANDING_CONTROL.sender}
      </Text>
    </MarketingSplitBlock>
  );
}

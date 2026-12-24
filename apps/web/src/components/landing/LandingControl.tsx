import { PaperAirplaneIcon } from "@heroicons/react/24/outline";
import { cn, Heading, Text } from "@huglead/ui";
import { LANDING_CONTROL } from "../../content/marketing-copy";
import { marketingSurfaceClassName } from "../marketing/marketing-surface.constant";
import { marketingHeadingClassName } from "../marketing/marketing-type.constant";

const HEADING_ID = "you-stay-in-control-heading";

export function LandingControl() {
  return (
    <section
      aria-labelledby={HEADING_ID}
      className={cn(
        marketingSurfaceClassName,
        "flex min-h-54 flex-col rounded-feature px-5.5 py-6 md:px-7.5 md:py-7",
      )}
      id="you-stay-in-control"
    >
      <span className="flex size-11 items-center justify-center rounded-card bg-accent-wash">
        <PaperAirplaneIcon aria-hidden="true" className="size-5.5 text-accent" />
      </span>

      <Heading
        className={cn(marketingHeadingClassName(24, 26), "mt-auto pt-5.5")}
        id={HEADING_ID}
        level={2}
      >
        {LANDING_CONTROL.heading}
      </Heading>
      <Text className="mt-2 text-base/6 tracking-snug text-pretty text-fg-soft">
        <strong className="font-medium text-fg">{LANDING_CONTROL.promise}</strong>{" "}
        {LANDING_CONTROL.sender}
      </Text>
    </section>
  );
}

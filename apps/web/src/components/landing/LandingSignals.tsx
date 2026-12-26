import { BoltIcon } from "@heroicons/react/24/outline";
import { cn, Text } from "@huglead/ui";
import { LANDING_EXAMPLE, LANDING_SIGNALS } from "../../content/marketing-copy";
import { SIGNAL_PHOTO } from "./landing-photos";
import { LandingLeadHeader } from "./LandingLeadHeader";
import { LandingTile } from "./LandingTile";
import { LandingValue } from "./LandingValue";
import { WarmEdge } from "./WarmEdge";

export function LandingSignals() {
  return (
    <LandingValue
      className="bg-linear-to-b from-landing-fog from-55% to-landing-mist"
      copy={LANDING_SIGNALS}
      id="signals"
    >
      <LandingTile
        className="min-h-124 bg-landing-photo-signal"
        label={LANDING_SIGNALS.pictureLabel}
        photo={SIGNAL_PHOTO}
      >
        <div
          className={cn(
            "relative flex grow flex-col justify-center py-16 landing-tile:pt-0 landing-tile:pb-14",
            "reveal-waiting:translate-y-75 reveal-shown:animate-landing-feed",
          )}
        >
          <div
            className={cn(
              "relative z-1 mx-4 flex flex-col gap-3.5 rounded-landing-panel bg-bg px-5 pt-5 pb-5.5",
              "shadow-landing-lead max-[24rem]:mx-3 max-[24rem]:px-4",
              "landing-tile:mx-15 landing-tile:gap-4.5 landing-tile:px-6 landing-tile:pt-6",
              "landing-tile:pb-6.5 reveal-waiting:scale-94 reveal-shown:animate-landing-lift",
            )}
          >
            <LandingLeadHeader detail={LANDING_EXAMPLE.source} />
            <Text
              className={cn(
                "text-xl/6.75 tracking-landing-quote",
                "landing-tile:text-page/8.25 landing-tile:tracking-heading",
              )}
            >
              “{LANDING_EXAMPLE.post}”
            </Text>
            <WarmEdge className="inset-x-4.5 reveal-shown:[animation-delay:1100ms]" />
          </div>

          <div
            className={cn(
              "relative mx-7 -mt-6 flex items-center gap-3 rounded-landing-panel bg-landing-why",
              "px-4.5 pt-9.5 pb-3.5 shadow-landing-note max-[24rem]:mx-5",
              "landing-tile:mx-21 landing-tile:gap-3.5 landing-tile:px-5.5 landing-tile:pt-8.5",
              "landing-tile:pb-3.75",
              "reveal-waiting:-translate-y-full reveal-shown:animate-landing-tuck",
            )}
          >
            <BoltIcon className="size-5.5 shrink-0 fill-landing-warm text-landing-bolt" />
            <div className="min-w-0">
              <Text className="text-label/5 font-medium text-landing-why-ink">Why now</Text>
              <Text className="text-prose/5.75 font-medium tracking-landing-copy">
                {LANDING_EXAMPLE.whyNow}
              </Text>
            </div>
          </div>
        </div>
      </LandingTile>
    </LandingValue>
  );
}

import { BoltIcon } from "@heroicons/react/24/outline";
import { cn, Text } from "@huglead/ui";
import {
  LANDING_EXAMPLE,
  LANDING_FEED,
  LANDING_SIGNALS,
  type LandingFeedPost,
} from "../../content/marketing-copy";
import { SIGNAL_PHOTO } from "./landing-photos";
import { LandingAvatar } from "./LandingAvatar";
import { LandingLeadHeader } from "./LandingLeadHeader";
import { LandingTile } from "./LandingTile";
import { LandingValue } from "./LandingValue";
import { WarmEdge } from "./WarmEdge";

interface FeedPostProps {
  className?: string;
  feedPost: LandingFeedPost;
}

function FeedPost({ className, feedPost }: Readonly<FeedPostProps>) {
  const { initials, person, post, role } = feedPost;

  return (
    <div className={cn("flex flex-col gap-2.5 rounded-landing-panel p-4", className)}>
      <div className="flex items-center gap-3">
        <LandingAvatar
          className={cn(
            "size-9 bg-white/60 text-dense/4.5 text-landing-fg-dusk max-[22.5rem]:hidden",
          )}
          initials={initials}
        />
        <div className="min-w-0">
          <Text className="text-label/4.5 font-medium text-landing-fg-sky">{person}</Text>
          <Text className="text-dense/4.25 text-landing-fg-dusk">{role} · Example</Text>
        </div>
      </div>
      <Text className="text-row/5.25 tracking-landing-ui text-landing-fg-sky">{post}</Text>
    </div>
  );
}

/** Value 1: a feed that stops at the one post that asks for what you sell. */
export function LandingSignals() {
  return (
    <LandingValue
      className="bg-linear-to-b from-landing-fog from-55% to-landing-mist"
      copy={LANDING_SIGNALS}
      id="signals"
    >
      <LandingTile
        className="min-h-141 bg-landing-photo-signal"
        label={LANDING_SIGNALS.pictureLabel}
        photo={SIGNAL_PHOTO}
      >
        <div
          className={cn(
            "relative flex grow flex-col pt-28.5 landing-tile:pt-25.75",
            "reveal-waiting:translate-y-75 reveal-shown:animate-landing-feed",
          )}
        >
          <FeedPost
            className={cn(
              "absolute inset-x-8 top-25.5 -translate-y-full bg-white/50 max-[24rem]:inset-x-6",
              "landing-tile:inset-x-26.25 landing-tile:top-21.25",
            )}
            feedPost={LANDING_FEED.before}
          />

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

          <div className="mt-auto pt-7">
            <div className="h-20 landing-tile:h-26.75">
              <FeedPost
                className={cn("mx-8 bg-white/82 max-[24rem]:mx-6 landing-tile:mx-26.25")}
                feedPost={LANDING_FEED.after}
              />
            </div>
          </div>
        </div>
      </LandingTile>
    </LandingValue>
  );
}

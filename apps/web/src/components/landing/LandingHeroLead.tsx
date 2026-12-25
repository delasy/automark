import { cn, LinkedInLogo, Text } from "@huglead/ui";
import { LANDING_EXAMPLE } from "../../content/marketing-copy";
import { LandingChip } from "./LandingChip";
import { WarmEdge } from "./WarmEdge";

const labelClassName = cn("text-label/5 text-landing-fg-muted");

/** One example lead: a line of glass from 900px, a card below that. */
export function LandingHeroLead() {
  const { person, post, whyNow } = LANDING_EXAMPLE;

  return (
    <div className="relative px-5 pb-7 sm:px-6 sm:pb-12 landing-strip:px-12">
      <div
        className={cn(
          "relative mx-auto flex max-w-336 flex-col gap-3 rounded-landing-panel landing-glass p-4",
          "shadow-landing-strip motion-safe:animate-landing-rise",
          "max-landing-strip:[--landing-glass:0.72]",
          "landing-strip:flex-row landing-strip:items-center landing-strip:justify-between",
          "landing-strip:gap-6 landing-strip:px-6 landing-strip:py-5",
        )}
      >
        <div
          className={cn(
            "grid min-w-0 grid-cols-[auto_1fr] items-center gap-3",
            "landing-strip:gap-y-0.5",
          )}
        >
          <span
            className={cn(
              "flex size-10 items-center justify-center rounded-landing-control bg-white",
              "landing-strip:row-span-2",
            )}
          >
            <LinkedInLogo className="size-5" />
          </span>
          <Text className={labelClassName}>
            {person}, <br className="landing-strip:hidden" />
            found in a public LinkedIn post
          </Text>
          <blockquote
            className={cn(
              "col-span-2 text-base/5.75 font-medium tracking-landing-copy text-fg",
              "landing-strip:col-span-1 landing-strip:text-card/5.5 landing-strip:tracking-snug",
            )}
          >
            {post}
          </blockquote>
        </div>

        <span
          className={cn(
            "h-px shrink-0 bg-landing-fg-muted/18",
            "landing-strip:h-11 landing-strip:w-px",
          )}
        />

        <div className="relative landing-strip:contents">
          <div className="flex min-w-0 flex-col gap-0.5">
            <Text className={labelClassName}>Why now</Text>
            <Text
              className={cn(
                "text-card/5.5 font-medium tracking-landing-copy landing-strip:tracking-snug",
              )}
            >
              {whyNow}
            </Text>
          </div>
          <LandingChip
            className="max-landing-strip:absolute max-landing-strip:-top-1.75 max-landing-strip:right-0"
            kind="example"
            surface="glass"
          />
        </div>

        <WarmEdge
          className={cn(
            "inset-x-5 motion-safe:animate-landing-draw motion-safe:[animation-delay:600ms]",
            "landing-strip:inset-x-6",
          )}
        />
      </div>
    </div>
  );
}

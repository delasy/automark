import { cn } from "@huglead/ui";
import type { LandingChannel } from "../../content/marketing-copy";
import { brandDescription } from "../../lib/brand";
import { LandingChannelIcon } from "./LandingChannelIcon";

interface NamedSource {
  channel: LandingChannel;
  iconClassName: string;
  tileClassName: string;
}

const SOURCES: ReadonlyMap<string, NamedSource> = new Map([
  ["Reddit", { channel: "reddit", iconClassName: cn("size-4"), tileClassName: cn("bg-white") }],
  ["X", { channel: "x", iconClassName: cn("size-3"), tileClassName: cn("bg-black text-white") }],
  [
    "LinkedIn",
    { channel: "linkedin", iconClassName: cn("size-3.5"), tileClassName: cn("bg-white") },
  ],
]);

const DESCRIPTION_PARTS = brandDescription.split(/\b(Reddit|X|LinkedIn)\b/);

export function LandingHeroDescription() {
  return DESCRIPTION_PARTS.map((part) => {
    const source = SOURCES.get(part);

    if (source === undefined) {
      return part;
    }

    return (
      <span className="whitespace-nowrap" key={part}>
        <span
          className={cn(
            "mr-1.25 ml-0.75 inline-flex size-5.5 items-center justify-center rounded-md align-middle",
            "shadow-landing-button-flat",
            source.tileClassName,
          )}
        >
          <LandingChannelIcon channel={source.channel} className={source.iconClassName} />
        </span>
        {part}
      </span>
    );
  });
}

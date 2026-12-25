import { cn } from "@huglead/ui";

interface Cable {
  /** When the anchor on the card appears, together with the card. */
  anchorDelay: string;
  cableDelay: string;
  cardY: number;
  /** From the anchor on "What you sell" to a card's left edge. */
  path: string;
}

interface LandingCableLinkProps {
  className?: string;
  /** Adds the anchor on the card above, where the cable starts. */
  first?: boolean;
}

const LINK_LENGTH = 24;
const FIRST_LINK_LENGTH = 28;

const CABLES: readonly Cable[] = [
  {
    anchorDelay: cn("reveal-shown:[animation-delay:1050ms]"),
    cableDelay: cn("reveal-shown:[animation-delay:800ms]"),
    cardY: 104,
    path: "M234 196Q292 176 312 104",
  },
  {
    anchorDelay: cn("reveal-shown:[animation-delay:1200ms]"),
    cableDelay: cn("reveal-shown:[animation-delay:950ms]"),
    cardY: 246,
    path: "M234 196Q268 238 312 246",
  },
  {
    anchorDelay: cn("reveal-shown:[animation-delay:1350ms]"),
    cableDelay: cn("reveal-shown:[animation-delay:1100ms]"),
    cardY: 408,
    path: "M234 196Q246 340 312 408",
  },
];

const cableClassName = cn("fill-none stroke-landing-cable stroke-[1.75] [stroke-linecap:round]");
const anchorClassName = cn("fill-white stroke-landing-cable stroke-[1.75]");

/**
 * The dashed cables of value 3 on its 690x620 tile. A solid copy of each cable in its mask runs out
 * from the start, so the dashes stay in place while they appear.
 */
export function LandingCables({ className }: Readonly<{ className?: string }>) {
  return (
    <svg
      aria-hidden="true"
      className={cn("pointer-events-none absolute inset-0 h-155 w-172.5", className)}
      viewBox="0 0 690 620"
      xmlns="http://www.w3.org/2000/svg"
    >
      {CABLES.map(({ anchorDelay, cableDelay, cardY, path }) => (
        <g key={cardY}>
          <mask
            height="330"
            id={`landing-cable-${cardY}`}
            maskUnits="userSpaceOnUse"
            width="100"
            x="225"
            y="90"
          >
            <path
              className={cn(
                "fill-none stroke-white stroke-[6] [stroke-dasharray:1_2]",
                "reveal-waiting:[stroke-dashoffset:1] reveal-shown:animate-landing-cable",
                cableDelay,
              )}
              d={path}
              pathLength="1"
            />
          </mask>
          <path
            className={cn(cableClassName, "[stroke-dasharray:5_6]")}
            d={path}
            mask={`url(#landing-cable-${cardY})`}
          />
          <circle
            className={cn(
              anchorClassName,
              "reveal-waiting:opacity-0 reveal-shown:animate-landing-arrive",
              anchorDelay,
            )}
            cx="312"
            cy={cardY}
            r="4"
          />
        </g>
      ))}
      <circle className={anchorClassName} cx="234" cy="196" r="5" />
    </svg>
  );
}

/** One gap of the phone's vertical cable, down to the top edge of the next card. */
export function LandingCableLink({ className, first = false }: Readonly<LandingCableLinkProps>) {
  const length = first ? FIRST_LINK_LENGTH : LINK_LENGTH;

  return (
    <svg
      aria-hidden="true"
      className={cn("relative z-1 w-4 shrink-0 overflow-visible", first ? "h-7" : "h-6", className)}
      viewBox={`0 0 16 ${length}`}
      xmlns="http://www.w3.org/2000/svg"
    >
      <path className={cn(cableClassName, "[stroke-dasharray:4_5]")} d={`M8 5V${length - 5}`} />
      {first ? <circle className={anchorClassName} cx="8" cy="0" r="5" /> : null}
      <circle className={anchorClassName} cx="8" cy={length} r="4" />
    </svg>
  );
}

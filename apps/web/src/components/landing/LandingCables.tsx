import { cn } from "@huglead/ui";

interface Cable {
  anchorDelay: string;
  cableDelay: string;
  cardY: number;
  path: string;
}

interface LandingCableLinkProps {
  className?: string;
  first?: boolean;
}

const LINK_LENGTH = 24;
const FIRST_LINK_LENGTH = 28;

const CABLES: readonly Cable[] = [
  {
    anchorDelay: cn("reveal-shown:[animation-delay:250ms]"),
    cableDelay: cn("reveal-shown:[animation-delay:0ms]"),
    cardY: 118,
    path: "M234 218Q292 196 312 118",
  },
  {
    anchorDelay: cn("reveal-shown:[animation-delay:400ms]"),
    cableDelay: cn("reveal-shown:[animation-delay:150ms]"),
    cardY: 273,
    path: "M234 218Q268 264 312 273",
  },
  {
    anchorDelay: cn("reveal-shown:[animation-delay:550ms]"),
    cableDelay: cn("reveal-shown:[animation-delay:300ms]"),
    cardY: 429,
    path: "M234 218Q246 362 312 429",
  },
];

const cableClassName = cn("fill-none stroke-landing-cable stroke-[1.75] [stroke-linecap:round]");
const anchorClassName = cn("fill-white stroke-landing-cable stroke-[1.75]");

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
            height="335"
            id={`landing-cable-${cardY}`}
            maskUnits="userSpaceOnUse"
            width="100"
            x="225"
            y="105"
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
      <circle className={anchorClassName} cx="234" cy="218" r="5" />
    </svg>
  );
}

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

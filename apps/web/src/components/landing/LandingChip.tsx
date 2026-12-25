import { Chip, cn } from "@huglead/ui";

type LandingChipKind = "example" | "soon";
type LandingChipSurface = "glass" | "photo" | "white";

interface LandingChipProps {
  className?: string;
  kind: LandingChipKind;
  surface?: LandingChipSurface;
}

const labels: Record<LandingChipKind, string> = { example: "Example", soon: "Soon" };

const surfaceClassNames: Record<LandingChipSurface, string> = {
  glass: cn("bg-white/75"),
  photo: cn("bg-white"),
  white: cn("bg-landing-tint"),
};

/** The round "Example" and "Soon" marks. `surface` is what an Example chip lies on. */
export function LandingChip({ className, kind, surface = "white" }: Readonly<LandingChipProps>) {
  return (
    <Chip
      className={cn(
        "h-6.5 rounded-full px-2.5 text-label/5 tracking-normal",
        kind === "soon"
          ? "bg-landing-soon text-landing-soon-ink"
          : cn("text-landing-fg-sky", surfaceClassNames[surface]),
        className,
      )}
    >
      {labels[kind]}
    </Chip>
  );
}

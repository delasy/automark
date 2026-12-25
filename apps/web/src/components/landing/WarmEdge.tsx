import { cn } from "@huglead/ui";

interface WarmEdgeProps {
  className?: string;
}

/** The warm line on a panel's top edge. Inside `LandingReveal` it draws itself once. */
export function WarmEdge({ className }: Readonly<WarmEdgeProps>) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-x-6 top-0 h-0.75 landing-warm-edge",
        "reveal-waiting:[clip-path:inset(0_100%_0_0)] reveal-shown:animate-landing-draw",
        className,
      )}
    />
  );
}

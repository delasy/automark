import { cn } from "@huglead/ui";

interface LandingMeterProps {
  className?: string;
  fillClassName: string;
}

export function LandingMeter({ className, fillClassName }: Readonly<LandingMeterProps>) {
  return (
    <span className={cn("block h-0.75 rounded-full bg-landing-track", className)}>
      <span
        className={cn(
          "block h-full origin-left rounded-full bg-accent",
          "reveal-waiting:scale-x-0 reveal-shown:animate-landing-fill",
          fillClassName,
        )}
      />
    </span>
  );
}

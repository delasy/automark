import { cn } from "@huglead/ui";

interface LandingTypedProps {
  children: string;
  className?: string;
}

/** A text that types itself once inside `LandingReveal`. The room it needs is there from the start. */
export function LandingTyped({ children, className }: Readonly<LandingTypedProps>) {
  return (
    <span
      className={cn(
        "landing-typed reveal-waiting:[-webkit-text-fill-color:transparent]",
        "reveal-shown:animate-landing-type",
        className,
      )}
    >
      {children}
    </span>
  );
}

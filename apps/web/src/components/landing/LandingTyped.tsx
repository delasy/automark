import { cn } from "@huglead/ui";

interface LandingTypedProps {
  children: string;
  className?: string;
}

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

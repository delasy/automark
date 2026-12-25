import { cn, Heading } from "@huglead/ui";

type LandingHeadlineSize = "section" | "value";

interface LandingHeadlineProps {
  className?: string;
  first: string;
  id: string;
  second: string;
  size: LandingHeadlineSize;
}

const sizeClassNames: Record<LandingHeadlineSize, string> = {
  section: cn("text-landing-section tracking-landing-section"),
  value: cn("text-landing-value tracking-landing-value"),
};

export function LandingHeadline({
  className,
  first,
  id,
  second,
  size,
}: Readonly<LandingHeadlineProps>) {
  return (
    <Heading
      className={cn("font-landing-light font-light text-balance", sizeClassNames[size], className)}
      id={id}
      level={2}
    >
      <span className="block">{first}</span>{" "}
      <span className="block text-landing-headline-soft">{second}</span>
    </Heading>
  );
}

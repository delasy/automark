import { cn, Text } from "@huglead/ui";

interface LandingAvatarProps {
  className?: string;
  initials: string;
}

/** An invented person's initials; `className` sizes the circle and its letters. */
export function LandingAvatar({ className, initials }: Readonly<LandingAvatarProps>) {
  return (
    <Text
      as="span"
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full bg-landing-soon font-medium",
        "tracking-normal text-landing-soon-ink",
        className,
      )}
    >
      {initials}
    </Text>
  );
}

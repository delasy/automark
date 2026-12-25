import { EnvelopeIcon, NewspaperIcon } from "@heroicons/react/24/outline";
import { cn, LinkedInLogo, RedditLogo, XLogo } from "@huglead/ui";
import type { ComponentType } from "react";
import type { LandingChannel } from "../../content/marketing-copy";

interface LandingChannelIconProps {
  channel: LandingChannel;
  className?: string;
}

const icons: Record<LandingChannel, ComponentType<{ className?: string }>> = {
  email: EnvelopeIcon,
  linkedin: LinkedInLogo,
  news: NewspaperIcon,
  reddit: RedditLogo,
  x: XLogo,
};

/** Where a lead was found or is written to. */
export function LandingChannelIcon({ channel, className }: Readonly<LandingChannelIconProps>) {
  const Icon = icons[channel];

  return <Icon className={cn("shrink-0", className)} />;
}

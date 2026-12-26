import { cn, Text } from "@huglead/ui";
import type { LandingChannel, LandingPortrait } from "../../content/marketing-copy";
import { LandingAvatar } from "./LandingAvatar";
import { LandingChannelIcon } from "./LandingChannelIcon";

interface LandingLeadHeaderProps {
  channel?: LandingChannel;
  className?: string;
  detail: string;
  detailClassName?: string;
  name: string;
  nameClassName?: string;
  portrait: LandingPortrait;
}

export function LandingLeadHeader({
  channel,
  className,
  detail,
  detailClassName,
  name,
  nameClassName,
  portrait,
}: Readonly<LandingLeadHeaderProps>) {
  return (
    <div className={cn("flex items-center gap-3 max-[24rem]:gap-2.5", className)}>
      <LandingAvatar className="size-10 landing-tile:size-12" portrait={portrait} />
      <div className="flex min-w-0 grow flex-col gap-px">
        <Text className={cn("text-lead/5.75 font-medium tracking-snug", nameClassName)}>
          {name}
        </Text>
        <Text
          className={cn(
            "flex items-center gap-1.75 text-sm/5 text-balance text-landing-fg-muted",
            detailClassName,
          )}
        >
          {channel === undefined ? null : (
            <LandingChannelIcon channel={channel} className="size-3.75" />
          )}
          {detail}
        </Text>
      </div>
    </div>
  );
}

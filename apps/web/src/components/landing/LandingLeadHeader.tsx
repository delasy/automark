import { cn, LinkedInLogo, Text } from "@huglead/ui";
import { LANDING_EXAMPLE } from "../../content/marketing-copy";
import { LandingAvatar } from "./LandingAvatar";
import { LandingChip } from "./LandingChip";

interface LandingLeadHeaderProps {
  detail: string;
  detailClassName?: string;
}

/**
 * The example lead's name on a white card, which has to be `relative`: on phones the Example chip
 * sits in its corner. Under 384px the parts move closer, and under 360px the initials go.
 */
export function LandingLeadHeader({ detail, detailClassName }: Readonly<LandingLeadHeaderProps>) {
  return (
    <div className="flex items-center gap-3 max-[24rem]:gap-2">
      <LandingAvatar
        className={cn(
          "size-10 text-sm/5.5 max-[22.5rem]:hidden landing-tile:size-12 landing-tile:text-base/5.5",
        )}
        initials={LANDING_EXAMPLE.initials}
      />
      <div className="flex min-w-0 grow flex-col gap-px">
        <Text
          className={cn(
            "text-lead/5.75 font-medium tracking-snug landing-tile:text-heading-19/6.5",
          )}
        >
          {LANDING_EXAMPLE.person}
        </Text>
        <Text
          className={cn(
            "flex items-center gap-1.75 text-label/5 text-landing-fg-muted",
            detailClassName,
          )}
        >
          <LinkedInLogo className="size-3.75 shrink-0" />
          {detail}
        </Text>
      </div>
      <LandingChip
        className={cn(
          "max-landing-tile:absolute max-landing-tile:top-4 max-landing-tile:right-4",
          "max-[24rem]:right-3",
        )}
        kind="example"
      />
    </div>
  );
}

import { cn, Text } from "@huglead/ui";
import {
  LANDING_EXAMPLE,
  LANDING_PRIORITY_NAMES,
  LANDING_RANKED_LEADS,
  LANDING_SCORING,
  LANDING_TOP_PRIORITY,
  type LandingRankedLead,
} from "../../content/marketing-copy";
import { SCORE_PHOTO } from "./landing-photos";
import { LandingAvatar } from "./LandingAvatar";
import { LandingChannelIcon } from "./LandingChannelIcon";
import { LandingLeadHeader } from "./LandingLeadHeader";
import { LandingTile } from "./LandingTile";
import { LandingValue } from "./LandingValue";

interface RankClassNames {
  avatar: string;
  icon: string;
  name: string;
  priority: string;
  row: string;
}

interface RankedLeadProps {
  classNames: RankClassNames;
  lead: LandingRankedLead;
}

const rankClassName = cn(
  "relative reveal-waiting:translate-y-(--landing-rank-from) reveal-shown:animate-landing-rank",
);

const RANKS: readonly [RankClassNames, RankClassNames, RankClassNames] = [
  {
    avatar: cn("landing-tile:size-10"),
    icon: cn("size-3.75"),
    name: cn("text-lead/5.5"),
    priority: cn("landing-tile:text-3xl/7.5"),
    row: cn(
      "mx-6 mt-2.75 h-21 bg-white/90 pr-4 shadow-landing-rank-2 [--landing-rank-from:11.5rem]",
      "[--landing-rank-over:1] max-[24rem]:mx-3.5 landing-tile:mx-16 landing-tile:h-19",
      "landing-tile:[--landing-rank-from:9.25rem]",
    ),
  },
  {
    avatar: cn("landing-tile:size-9"),
    icon: cn("size-3.25"),
    name: cn("text-base/5.5"),
    priority: cn("landing-tile:text-page/6.5"),
    row: cn(
      "mx-7.5 mt-2 h-21 bg-white/72 pr-3.5 shadow-landing-rank-3",
      "[--landing-rank-from:-20.5rem] max-[24rem]:mx-4 landing-tile:mx-20 landing-tile:h-17",
      "landing-tile:[--landing-rank-from:-17rem]",
    ),
  },
  {
    avatar: cn("landing-tile:size-8"),
    icon: cn("size-4 text-landing-fg-sky"),
    name: cn("text-base/5.5"),
    priority: cn("landing-tile:text-landing-21/6"),
    row: cn(
      "mx-9 mt-2 h-21 bg-white/56 pr-3 [--landing-rank-from:-20.5rem] max-[24rem]:mx-4.5",
      "landing-tile:mx-24 landing-tile:h-15 landing-tile:[--landing-rank-from:-17rem]",
    ),
  },
];

function RankedLead({ classNames, lead }: Readonly<RankedLeadProps>) {
  const { channel, name, portrait, priority, reason } = lead;

  return (
    <div
      className={cn(
        rankClassName,
        "flex items-center gap-2.75 rounded-landing-panel pl-3.5 max-[24rem]:gap-2",
        "landing-tile:mt-2.5 landing-tile:gap-3.25 landing-tile:pr-5.5 landing-tile:pl-4.5",
        "max-[24rem]:px-2.5",
        classNames.row,
      )}
    >
      <LandingAvatar
        className={cn("size-9 max-sm:hidden", classNames.avatar)}
        portrait={portrait}
      />
      <div className="flex min-w-0 grow flex-col gap-px">
        <Text
          className={cn(
            "flex items-center gap-1.75 font-medium tracking-landing-ui whitespace-nowrap",
            "max-[24rem]:gap-1 max-[22.5rem]:text-sm/5",
            classNames.name,
          )}
        >
          {name}
          <LandingChannelIcon channel={channel} className={classNames.icon} />
        </Text>
        <Text
          className={cn(
            "text-base/5.5 tracking-landing-ui text-landing-fg-row max-[22.5rem]:text-sm/5",
          )}
        >
          {reason}
        </Text>
      </div>
      <Text
        as="span"
        className="flex w-13 shrink-0 flex-col items-center text-sm/4.5 text-landing-fg-row"
      >
        <span
          className={cn(
            "font-landing-light text-heading-26/6.5 font-light tracking-tighter text-fg",
            classNames.priority,
          )}
        >
          {priority}
        </span>
        {LANDING_PRIORITY_NAMES[priority]}
      </Text>
    </div>
  );
}

export function LandingScoring() {
  const [second, third, fourth] = LANDING_RANKED_LEADS;
  const [secondClassNames, thirdClassNames, fourthClassNames] = RANKS;

  return (
    <LandingValue copy={LANDING_SCORING} id="scoring" tileLeft>
      <LandingTile
        className="min-h-159 bg-landing-photo-score pt-32.5 pb-4.5 landing-tile:pt-45 landing-tile:pb-0"
        label={LANDING_SCORING.pictureLabel}
        photo={SCORE_PHOTO}
      >
        <div
          className={cn(
            rankClassName,
            "mx-4 flex flex-col gap-4 rounded-landing-panel bg-bg p-5 shadow-landing-rank-1",
            "[--landing-rank-from:11.5rem] [--landing-rank-over:2] max-[24rem]:mx-3",
            "max-[24rem]:px-4 landing-tile:mx-8 landing-tile:flex-row landing-tile:gap-0",
            "landing-tile:p-6 landing-tile:[--landing-rank-from:9.25rem]",
          )}
        >
          <div
            className={cn(
              "flex grow flex-col justify-between gap-3.5 landing-tile:gap-4 landing-tile:pr-6",
            )}
          >
            <LandingLeadHeader detail={LANDING_EXAMPLE.company} detailClassName="text-base/5.5" />
            <Text
              className={cn(
                "text-xl/6.75 tracking-landing-quote",
                "landing-tile:text-landing-quote/7.5 landing-tile:tracking-heading",
              )}
            >
              “{LANDING_EXAMPLE.question}”
            </Text>
          </div>

          <div
            className={cn(
              "flex items-center gap-4 border-t border-landing-line pt-4 max-[24rem]:gap-3",
              "landing-tile:w-43.25 landing-tile:shrink-0 landing-tile:flex-col",
              "landing-tile:items-start landing-tile:justify-center landing-tile:gap-2.5",
              "landing-tile:border-t-0 landing-tile:border-l landing-tile:pt-0 landing-tile:pl-6",
            )}
          >
            <Text
              as="span"
              className={cn(
                "font-landing-light text-heading-54/11.5 font-light tracking-landing-score",
                "landing-tile:text-landing-score/14",
              )}
            >
              {LANDING_TOP_PRIORITY.value}
            </Text>
            <Text as="span" className="text-base/5.5 font-medium">
              {LANDING_TOP_PRIORITY.label}
            </Text>
          </div>
        </div>

        <RankedLead classNames={secondClassNames} lead={second} />
        <RankedLead classNames={thirdClassNames} lead={third} />
        <RankedLead classNames={fourthClassNames} lead={fourth} />
      </LandingTile>
    </LandingValue>
  );
}

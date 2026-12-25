import { cn, Text } from "@huglead/ui";
import type { CSSProperties } from "react";
import {
  LANDING_EXAMPLE,
  LANDING_RANKED_LEADS,
  LANDING_SCORING,
  LANDING_TOP_SCORE,
  type LandingRankedLead,
} from "../../content/marketing-copy";
import { SCORE_PHOTO } from "./landing-photos";
import { LandingAvatar } from "./LandingAvatar";
import { LandingChannelIcon } from "./LandingChannelIcon";
import { LandingLeadHeader } from "./LandingLeadHeader";
import { LandingMeter } from "./LandingMeter";
import { LandingTile } from "./LandingTile";
import { LandingValue } from "./LandingValue";
import { WarmEdge } from "./WarmEdge";

type CountStyle = CSSProperties & Record<"--landing-count-to", number>;

interface ScoreProps {
  className?: string;
  value: number;
}

interface FactorProps {
  fillClassName: string;
  label: string;
  value: number;
}

interface RankClassNames {
  avatar: string;
  icon: string;
  name: string;
  reason: string;
  row: string;
  score: string;
}

interface RankedLeadProps {
  classNames: RankClassNames;
  lead: LandingRankedLead;
}

const rankClassName = cn("relative reveal-waiting:opacity-0 reveal-shown:animate-landing-rank");

const FILL_DELAY_CLASS_NAME = cn("reveal-shown:[animation-delay:400ms]");

/*
 * `--landing-rank-from` is each lead's way from its place in the first, unsorted order: Ines,
 * Hollins & Wray, Tamsin, Osric. `--landing-rank-over` keeps the ones moving up on top.
 */
const RANKS: readonly [RankClassNames, RankClassNames, RankClassNames] = [
  {
    avatar: cn("landing-tile:size-10"),
    icon: cn("size-3.75"),
    name: cn("text-card/5"),
    reason: cn("landing-tile:text-row/5"),
    row: cn(
      "mx-6 mt-2.75 h-20 bg-white/90 pr-4 shadow-landing-rank-2 [--landing-rank-from:10.375rem]",
      "[--landing-rank-over:1] max-[24rem]:mx-4.5 landing-tile:mx-16 landing-tile:h-19",
      "landing-tile:[--landing-rank-from:9.25rem] reveal-shown:[animation-delay:360ms,1100ms]",
    ),
    score: cn("landing-tile:text-3xl/8.5"),
  },
  {
    avatar: cn("landing-tile:size-9"),
    icon: cn("size-3.25"),
    name: cn("text-row/5"),
    reason: cn("landing-tile:text-sm/5"),
    row: cn(
      "mx-7.5 mt-2 h-19.5 bg-white/72 pr-3.5 shadow-landing-rank-3",
      "[--landing-rank-from:-20.625rem] max-[24rem]:mx-5.5 landing-tile:mx-22 landing-tile:h-17",
      "landing-tile:[--landing-rank-from:-17.125rem] reveal-shown:[animation-delay:240ms,1100ms]",
    ),
    score: cn("landing-tile:text-page/8.5"),
  },
  {
    avatar: cn("landing-tile:size-8"),
    icon: cn("size-4 text-landing-fg-sky"),
    name: cn("text-label/5"),
    reason: cn("landing-tile:text-dense/5"),
    row: cn(
      "mx-9 mt-2 h-18 bg-white/56 pr-3 [--landing-rank-from:-20.625rem] max-[24rem]:mx-6.5",
      "landing-tile:mx-28 landing-tile:h-15 landing-tile:[--landing-rank-from:-17.125rem]",
    ),
    score: cn("landing-tile:text-landing-rank/8.5"),
  },
];

function Score({ className, value }: Readonly<ScoreProps>) {
  const style: CountStyle = { "--landing-count-to": value };

  return (
    <Text
      as="span"
      className={cn(
        "landing-counter block shrink-0 font-landing-light font-light",
        "reveal-shown:animate-landing-counted reveal-shown:before:animate-landing-count",
        className,
      )}
      style={style}
    >
      {value}
    </Text>
  );
}

function Factor({ fillClassName, label, value }: Readonly<FactorProps>) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1.5 landing-tile:flex-none">
      <div className="flex justify-between gap-1">
        <Text as="span" className="text-label/4.5 text-landing-fg-muted">
          {label}
        </Text>
        <Text as="span" className="text-label/4.5 font-medium">
          {value}
        </Text>
      </div>
      <LandingMeter fillClassName={cn(FILL_DELAY_CLASS_NAME, fillClassName)} />
    </div>
  );
}

function RankedLead({ classNames, lead }: Readonly<RankedLeadProps>) {
  const { channel, initials, name, reason, score } = lead;

  return (
    <div
      className={cn(
        rankClassName,
        "flex items-center gap-2.75 rounded-landing-panel pl-3.5 max-[24rem]:gap-2",
        "landing-tile:mt-2.5 landing-tile:gap-3.25 landing-tile:pr-5.5 landing-tile:pl-4.5",
        "max-[24rem]:px-3",
        classNames.row,
      )}
    >
      <LandingAvatar
        className={cn(
          "size-8 text-xs/4.5 max-[22.5rem]:hidden landing-tile:text-dense/4.5",
          classNames.avatar,
        )}
        initials={initials}
      />
      <div className="flex min-w-0 grow flex-col gap-px">
        <Text
          className={cn(
            "flex items-center gap-1.75 font-medium tracking-landing-ui whitespace-nowrap",
            classNames.name,
          )}
        >
          {name}
          <LandingChannelIcon channel={channel} className={classNames.icon} />
        </Text>
        <Text
          className={cn(
            "text-label/4.5 tracking-landing-ui text-landing-fg-row",
            classNames.reason,
          )}
        >
          {reason}
        </Text>
      </div>
      <Score
        className={cn(
          "w-8.5 text-right text-heading-26/8.5 tracking-tighter max-[24rem]:w-7.5 landing-tile:w-10",
          classNames.score,
        )}
        value={score}
      />
    </div>
  );
}

/** Value 2: four people rise out of the fog, get their scores and sort themselves. */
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
            "[--landing-rank-from:10.375rem] [--landing-rank-over:2] max-[24rem]:mx-3",
            "max-[24rem]:px-4 landing-tile:mx-8 landing-tile:flex-row landing-tile:gap-0",
            "landing-tile:p-6 landing-tile:[--landing-rank-from:9.25rem]",
            "reveal-shown:[animation-delay:120ms,1100ms]",
          )}
        >
          <div
            className={cn(
              "flex grow flex-col justify-between gap-3.5 landing-tile:gap-4 landing-tile:pr-6",
            )}
          >
            <LandingLeadHeader detail={LANDING_EXAMPLE.company} detailClassName="text-sm/5" />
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
              "landing-tile:items-stretch landing-tile:gap-2.5 landing-tile:border-t-0",
              "landing-tile:border-l landing-tile:pt-0 landing-tile:pl-6",
            )}
          >
            <Score
              className={cn(
                "w-15.5 text-heading-54/11.5 tracking-landing-score",
                "landing-tile:w-auto landing-tile:text-landing-score/14",
              )}
              value={LANDING_TOP_SCORE.total}
            />
            <Factor fillClassName="w-24/25" label="Intent" value={LANDING_TOP_SCORE.intent} />
            <Factor fillClassName="w-23/25" label="Fit" value={LANDING_TOP_SCORE.fit} />
          </div>
          <WarmEdge className="inset-x-4.5 reveal-shown:[animation-delay:1600ms]" />
        </div>

        <RankedLead classNames={secondClassNames} lead={second} />
        <RankedLead classNames={thirdClassNames} lead={third} />
        <RankedLead classNames={fourthClassNames} lead={fourth} />
      </LandingTile>
    </LandingValue>
  );
}

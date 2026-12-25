import { ArrowUpIcon, CheckIcon } from "@heroicons/react/24/outline";
import { MCP_URL } from "@huglead/shared/constants";
import { Chip, cn, Text } from "@huglead/ui";
import { FIRST_PROMPT_REQUEST, FIRST_PROMPT_WEBSITE } from "../../content/connect-assistants";
import {
  LANDING_EXAMPLE,
  LANDING_RANKED_LEADS,
  type LandingChannel,
} from "../../content/marketing-copy";
import { LandingChannelIcon } from "./LandingChannelIcon";
import { LandingChip } from "./LandingChip";
import { LandingMeter } from "./LandingMeter";
import { LandingTyped } from "./LandingTyped";
import { WarmEdge } from "./WarmEdge";

interface SearchedSource {
  channel: LandingChannel;
  fillClassName: string;
  iconClassName: string;
  label: string;
}

const URL_SCHEME = "https://";

const panelClassName = cn("bg-bg shadow-landing-setup");
const tallPanelClassName = cn(panelClassName, "min-h-61 rounded-landing-panel");
const lineClassName = cn(
  "[--landing-arrive-y:0.375rem] reveal-waiting:opacity-0 reveal-shown:animate-landing-arrive",
);
const messageClassName = cn("text-row/5.25 tracking-landing-copy");

/** From 1280px the three pictures share a row and play one after another, so the last two wait. */
const SOURCES: readonly SearchedSource[] = [
  {
    channel: "reddit",
    fillClassName: cn(
      "w-25/31 reveal-shown:[animation-delay:500ms] xl:reveal-shown:[animation-delay:1500ms]",
    ),
    iconClassName: cn("size-4.25"),
    label: "Reddit",
  },
  {
    channel: "x",
    fillClassName: cn(
      "w-19/31 reveal-shown:[animation-delay:600ms] xl:reveal-shown:[animation-delay:1600ms]",
    ),
    iconClassName: cn("size-3.5"),
    label: "X",
  },
  {
    channel: "linkedin",
    fillClassName: cn(
      "w-25/62 reveal-shown:[animation-delay:700ms] xl:reveal-shown:[animation-delay:1700ms]",
    ),
    iconClassName: cn("size-4"),
    label: "LinkedIn",
  },
  {
    channel: "news",
    fillClassName: cn(
      "w-11/62 reveal-shown:[animation-delay:800ms] xl:reveal-shown:[animation-delay:1800ms]",
    ),
    iconClassName: cn("size-4.5 text-landing-fg-muted"),
    label: "News",
  },
];

/** The MCP URL, connected, over a prompt that types itself. */
export function LandingPromptPanel() {
  return (
    <div className="flex flex-col gap-2.5">
      <div
        className={cn(
          panelClassName,
          "flex h-12 items-center justify-between gap-1.5 rounded-2xl pr-2.5 pl-4.5",
          "max-[24rem]:pr-2 max-[24rem]:pl-3.5",
        )}
      >
        <Text
          className={cn(
            "text-dense/5 whitespace-nowrap text-landing-fg-muted max-[22.5rem]:text-xs/5 md:text-sm/5",
          )}
        >
          <span className="max-[24rem]:hidden">{URL_SCHEME}</span>
          {MCP_URL.slice(URL_SCHEME.length)}
        </Text>
        <Chip
          className={cn(
            "h-7 gap-1.25 rounded-full bg-landing-connected pr-2.5 pl-2 text-dense/4.5",
            "tracking-normal text-success [&_svg]:size-3.25",
          )}
        >
          <CheckIcon strokeWidth={2.6} />
          Connected
        </Chip>
      </div>

      <div
        className={cn(
          panelClassName,
          "flex h-46.5 flex-col justify-between rounded-landing-panel pt-5 pr-3.5 pb-3.5 pl-5",
        )}
      >
        <Text className="text-2xl/8 tracking-heading">
          <LandingTyped className="reveal-shown:[animation-delay:500ms] reveal-shown:[animation-duration:500ms]">
            {FIRST_PROMPT_REQUEST}
          </LandingTyped>
          <br />
          <LandingTyped className="text-accent reveal-shown:[animation-delay:1000ms] reveal-shown:[animation-duration:400ms]">
            {FIRST_PROMPT_WEBSITE}
          </LandingTyped>
        </Text>
        <div className="flex items-center justify-between">
          <Text className="text-label/5 text-landing-headline-soft">Your assistant</Text>
          <span className="flex size-10 items-center justify-center rounded-full bg-accent">
            <ArrowUpIcon className="size-3.75 text-accent-fg" strokeWidth={2.4} />
          </span>
        </div>
      </div>
    </div>
  );
}

/** Who buys, and the places searched for them. */
export function LandingSearchPanel() {
  return (
    <div className={tallPanelClassName}>
      <div
        className={cn("flex h-18 items-center justify-between border-b border-landing-line px-5")}
      >
        <div>
          <Text className="text-label/5 text-landing-fg-muted">Who buys from you · Example</Text>
          <Text className="text-base/5.75 font-medium tracking-landing-copy">
            Small delivery teams
          </Text>
        </div>
        <CheckIcon className="size-5 shrink-0 text-success" strokeWidth={1.8} />
      </div>
      <div className="px-5 pt-2.5">
        {SOURCES.map(({ channel, fillClassName, iconClassName, label }) => (
          <div className="flex h-9.5 items-center gap-3" key={channel}>
            <span className="flex w-4.5 shrink-0 justify-center">
              <LandingChannelIcon channel={channel} className={iconClassName} />
            </span>
            <Text className="grow text-row/5.25 font-medium">{label}</Text>
            <LandingMeter
              className="w-31 shrink-0 max-[22.5rem]:w-24"
              fillClassName={fillClassName}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

/** The assistant's answer, which arrives line by line. */
export function LandingAnswerPanel() {
  const [secondLead] = LANDING_RANKED_LEADS;

  return (
    <div className={cn(tallPanelClassName, "relative")}>
      <div
        className={cn(
          "flex h-13 items-center justify-between border-b border-landing-line pr-3 pl-5",
        )}
      >
        <Text className="text-label/5 text-landing-fg-muted">Your assistant</Text>
        <LandingChip kind="example" />
      </div>
      <div className="flex flex-col gap-2.5 pt-3.5 pr-4.5 pb-4 pl-5">
        <Text
          className={cn(
            lineClassName,
            "text-row/5.25 tracking-landing-ui text-landing-fg-muted",
            "reveal-shown:[animation-delay:500ms] xl:reveal-shown:[animation-delay:2200ms]",
          )}
        >
          Two new leads today, best first:
        </Text>
        <div className="flex flex-col gap-0.75">
          <Text
            className={cn(
              lineClassName,
              messageClassName,
              "font-medium",
              "reveal-shown:[animation-delay:700ms] xl:reveal-shown:[animation-delay:2400ms]",
            )}
          >
            1. {LANDING_EXAMPLE.person}, {LANDING_EXAMPLE.company}
          </Text>
          <Text
            className={cn(
              lineClassName,
              messageClassName,
              "text-landing-fg-muted",
              "reveal-shown:[animation-delay:900ms] xl:reveal-shown:[animation-delay:2600ms]",
            )}
          >
            {LANDING_EXAMPLE.message}
          </Text>
        </div>
        <Text
          className={cn(
            lineClassName,
            messageClassName,
            "font-medium",
            "reveal-shown:[animation-delay:1100ms] xl:reveal-shown:[animation-delay:2800ms]",
          )}
        >
          2. {secondLead.name}, Fennimore Flowers
        </Text>
      </div>
      <WarmEdge
        className={cn(
          "inset-x-4.5",
          "reveal-shown:[animation-delay:500ms] xl:reveal-shown:[animation-delay:2200ms]",
        )}
      />
    </div>
  );
}

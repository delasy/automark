import { cn } from "@huglead/ui";
import type { ReactNode } from "react";
import {
  LANDING_FAQ,
  LANDING_FAQ_ANSWERS,
  type LandingChannel,
  type LandingFaqId,
} from "../../content/marketing-copy";
import { AssistantLogo, type LandingAssistantId } from "./AssistantLogo";
import { LandingChannelIcon } from "./LandingChannelIcon";
import { LandingFaqChat, type LandingFaqEntry } from "./LandingFaqChat";
import { LandingHeadline } from "./LandingHeadline";

interface LogoDisc {
  id: string;
  logo: ReactNode;
}

const HEADING_ID = "questions-heading";

const CHANNELS: ReadonlyArray<{ channel: LandingChannel; className: string }> = [
  { channel: "reddit", className: cn("size-4.25") },
  { channel: "x", className: cn("size-3.5") },
  { channel: "linkedin", className: cn("size-3.75") },
  { channel: "news", className: cn("size-4.25 text-landing-fg-muted") },
];

const ASSISTANTS: readonly LandingAssistantId[] = [
  "claude",
  "chatgpt",
  "gemini",
  "antigravity",
  "grok",
];

/** The answer beside them names each one, so screen readers skip these. */
function LogoDiscs({ discs }: Readonly<{ discs: readonly LogoDisc[] }>) {
  return (
    <span aria-hidden="true" className="mt-3.5 flex gap-1.5">
      {discs.map(({ id, logo }) => (
        <span className="flex size-8 items-center justify-center rounded-full bg-bg" key={id}>
          {logo}
        </span>
      ))}
    </span>
  );
}

const LOGOS: Partial<Record<LandingFaqId, ReactNode>> = {
  assistants: (
    <LogoDiscs
      discs={ASSISTANTS.map((id) => ({
        id,
        logo: <AssistantLogo className="size-4.25" id={id} />,
      }))}
    />
  ),
  sources: (
    <LogoDiscs
      discs={CHANNELS.map(({ channel, className }) => ({
        id: channel,
        logo: <LandingChannelIcon channel={channel} className={className} />,
      }))}
    />
  ),
};

function entry(id: LandingFaqId): LandingFaqEntry {
  return { ...LANDING_FAQ_ANSWERS[id], id, logos: LOGOS[id] };
}

/** Questions and answers as a chat: three are there, the others join when the reader asks them. */
export function LandingFaq() {
  return (
    <section
      aria-labelledby={HEADING_ID}
      className={cn(
        "overflow-x-clip bg-linear-to-b from-landing-dusk-high from-45% to-landing-dusk-low px-5",
        "py-18 sm:px-6 landing-tile:py-24 xl:pt-28 xl:pb-30",
      )}
      id="questions"
    >
      <div className="mx-auto flex max-w-249 flex-col gap-9 landing-tile:gap-12">
        <LandingHeadline
          first={LANDING_FAQ.first}
          id={HEADING_ID}
          second={LANDING_FAQ.second}
          size="section"
        />
        <LandingFaqChat
          hint={LANDING_FAQ.hint}
          opening={[entry("sources"), entry("assistants"), entry("messages")]}
          waiting={[entry("ranking"), entry("setup"), entry("cost"), entry("license")]}
        />
      </div>
    </section>
  );
}

import type { MessageChannel, Person, Signal } from "@huglead/db";
import { EVENT_KINDS } from "../grading/lead-score.js";
import { hasOwnWords } from "../sources/engagement.js";
import { draftingConstants } from "./constants.js";

export interface LeadChannel {
  channel: MessageChannel;
  maxLength: number;
  sendTo: string | null;
}

interface ReachableLead {
  person: Pick<Person, "email" | "profileUrl"> | null;
  personKey: string;
  topSignal: Pick<Signal, "externalId" | "kind" | "source" | "url"> | null;
}

const { directMaxLength, emailMaxLength, replyMaxLength, unaddressedDirectMaxLength } =
  draftingConstants;

const PROFILE_SITES = [
  { prefix: "https://linkedin.com/in/", maxLength: directMaxLength.linkedin },
  { prefix: "https://reddit.com/user/", maxLength: directMaxLength.reddit },
  { prefix: "https://x.com/", maxLength: directMaxLength.x },
];

function replyTo(signal: ReachableLead["topSignal"]): LeadChannel | null {
  if (signal === null || signal.source === "web") {
    return null;
  }

  const isInOwnThread = signal.kind === "engaging_own" && hasOwnWords(signal);

  if (EVENT_KINDS.has(signal.kind) && !isInOwnThread) {
    return null;
  }

  return { channel: "reply", maxLength: replyMaxLength[signal.source], sendTo: signal.url };
}

function directTo(profileUrl: string | undefined): LeadChannel | null {
  const site = PROFILE_SITES.find(({ prefix }) => profileUrl?.startsWith(prefix));

  return site === undefined || profileUrl === undefined
    ? null
    : { channel: "direct", maxLength: site.maxLength, sendTo: profileUrl };
}

function emailTo(address: string | null | undefined): LeadChannel | null {
  return address ? { channel: "email", maxLength: emailMaxLength, sendTo: address } : null;
}

export function leadChannels({ person, personKey, topSignal }: ReachableLead): LeadChannel[] {
  const channels = [
    replyTo(topSignal),
    directTo(person?.profileUrl) ?? directTo(personKey),
    emailTo(person?.email),
  ].filter((channel) => channel !== null);

  return channels.length > 0
    ? channels
    : [{ channel: "direct", maxLength: unaddressedDirectMaxLength, sendTo: null }];
}

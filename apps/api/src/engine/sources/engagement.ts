import type { Signal } from "@huglead/db";
import { engineConstants } from "../constants.js";
import { cleanUntrustedText, withoutLinks } from "../untrusted-text.js";

interface Engagement {
  did: string;
  post?: string;
  words?: string;
}

const OWN_WORDS = /^(?:comment|mention|reply):/;
const RAW_REACTION = /^Reacted \([A-Z_]+\) to /;
const PARAGRAPH = "\n\n";
const YOUR_POST = `${PARAGRAPH}Your post: `;
const ELLIPSIS = "\u2026";
const QUOTE_MARKS_LENGTH = ": \u201C\u201D".length;

export function hasOwnWords({ externalId }: Pick<Signal, "externalId">): boolean {
  return OWN_WORDS.test(externalId);
}

export function ownExternalId(id: string, productId: string): string {
  return `${id}:own:${productId}`;
}

export function shownSignalText({ text }: Pick<Signal, "text">, maxLength: number): string {
  return cleanUntrustedText(text, maxLength).replace(RAW_REACTION, "Reacted to ");
}

export function describeEngagement({ did, post = "", words = "" }: Engagement): string {
  const said = words.trim() === "" ? "" : `${PARAGRAPH}${words}`;
  return `${did}${said}${post === "" ? "" : `${YOUR_POST}${post}`}`;
}

function readEngagement(text: string): Required<Engagement> {
  const [did = ""] = text.split(PARAGRAPH, 1);
  const rest = text.slice(did.length);
  const quoteAt = rest.lastIndexOf(YOUR_POST);
  const words = quoteAt === -1 ? rest : rest.slice(0, quoteAt);
  const post = quoteAt === -1 ? "" : rest.slice(quoteAt + YOUR_POST.length);

  return { did, post, words: words.trim() };
}

export function authorWords({ kind, text }: Pick<Signal, "kind" | "text">): string {
  return kind === "engaging_own" ? readEngagement(text).words : text;
}

function shortened(text: string, maxLength: number): string {
  if (text.length <= maxLength) {
    return text;
  }

  const cut = cleanUntrustedText(text, maxLength - ELLIPSIS.length);
  const lastSpace = cut.lastIndexOf(" ");

  return `${cut.slice(0, lastSpace > 0 ? lastSpace : cut.length)}${ELLIPSIS}`;
}

export function engagementReason(signal: Pick<Signal, "externalId" | "text">): string {
  const { did, post, words } = readEngagement(signal.text);
  const quoted = withoutLinks(hasOwnWords(signal) ? words : post);
  const room = engineConstants.whyNowMaxLength - did.length - QUOTE_MARKS_LENGTH;

  return quoted === "" ? did : `${did}: \u201C${shortened(quoted, room)}\u201D`;
}

import type { MessageChannel, Product } from "@huglead/db";
import { containsLink } from "@huglead/shared/utils";
import { containsPhrase } from "../fingerprint.js";
import { cleanUntrustedText } from "../untrusted-text.js";
import { draftingConstants } from "./constants.js";

export type MessageProblem =
  "empty" | "too_long" | "placeholder" | "link" | "copied" | "undisclosed";

export interface MessageSources {
  postText: string;
  product: Pick<Product, "name" | "offer">;
  template: Record<"instructions" | "text", string | null>;
}

export interface MessageRules extends MessageSources {
  channel: MessageChannel;
  maxLength: number;
}

export interface WrittenMessage {
  disclosure: string;
  mentions_product: boolean;
  subject: string;
  text: string;
}

export interface CheckedMessage {
  problems: MessageProblem[];
  subject: string | null;
  text: string;
}

const { channelReasonMaxLength, copiedWordsInARow, subjectMaxLength } = draftingConstants;

const BRACES = /[{}]/;
const BRACKETS = ["[", "]"];
const DOTTED_NAME = /[\p{L}\p{M}\p{N}]\.\p{L}[\p{L}\p{M}]/u;
const NOT_IN_A_WORD = /[^\p{L}\p{M}\p{N}]/gu;
const DOMAIN_ENDING = /\.\p{L}+$/u;
const WITHOUT_SURROUNDING_PUNCTUATION = /[\p{L}\p{M}\p{N}@/_-](?:.*[\p{L}\p{M}\p{N}@_-])?/u;

const wordSegmenter = new Intl.Segmenter("en", { granularity: "word" });

function hasPlaceholder(text: string, { template }: MessageSources): boolean {
  return (
    BRACES.test(text) ||
    BRACKETS.some((bracket) => text.includes(bracket) && !template.text?.includes(bracket))
  );
}

function bareWords(text: string): string[] {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .split(/\s+/)
    .flatMap((word) => WITHOUT_SURROUNDING_PUNCTUATION.exec(word) ?? []);
}

function looksLikeLink(word: string): boolean {
  return containsLink(word) || word.includes("@") || DOTTED_NAME.test(word);
}

function hasForeignLink(text: string, { product, template }: MessageSources): boolean {
  const allowed = new Set(
    [template.text ?? "", template.instructions ?? "", product.name, product.offer].flatMap(
      bareWords,
    ),
  );

  return bareWords(text).some((word) => looksLikeLink(word) && !allowed.has(word));
}

function wordRuns(text: string): string[] {
  const words = Array.from(wordSegmenter.segment(text.toLowerCase()))
    .filter(({ isWordLike }) => isWordLike)
    .map(({ segment }) => segment.replace(NOT_IN_A_WORD, ""));

  return words
    .slice(copiedWordsInARow - 1)
    .map((_word, start) => words.slice(start, start + copiedWordsInARow).join(" "));
}

function isCopied(text: string, { postText }: MessageSources): boolean {
  const postRuns = new Set(wordRuns(postText));
  return wordRuns(text).some((run) => postRuns.has(run));
}

export function wordsOf(text: string): string[] {
  return Array.from(wordSegmenter.segment(text.normalize("NFKC"))).flatMap(({ segment }) =>
    segment.split(NOT_IN_A_WORD).filter((word) => word !== ""),
  );
}

function lowercase(words: readonly string[]): string[] {
  return words.map((word) => word.toLowerCase());
}

function isUsualWord(word: string): boolean {
  return word === word.toLowerCase();
}

export function namesProduct(words: readonly string[], name: readonly string[]): boolean {
  const isPlainName = name.every(isUsualWord) || words.every(isUsualWord);

  return words.some((_, start) => {
    const found = words.slice(start, start + name.length);

    return (
      containsPhrase(lowercase(found), lowercase(name)) &&
      (isPlainName || !found.every(isUsualWord))
    );
  });
}

function isUndisclosed(
  { disclosure, mentions_product: isMentioned, text }: WrittenMessage,
  { product }: MessageSources,
): boolean {
  const name = wordsOf(product.name.replace(DOMAIN_ENDING, ""));
  const words = wordsOf(text);
  const quoted = wordsOf(disclosure);

  const saysWho =
    containsPhrase(lowercase(words), lowercase(quoted)) &&
    !containsPhrase(lowercase(name), lowercase(quoted));

  return !saysWho && (isMentioned || namesProduct(words, name));
}

function contentProblems(text: string, sources: MessageSources): MessageProblem[] {
  const checks = [
    ["placeholder", hasPlaceholder],
    ["link", hasForeignLink],
    ["copied", isCopied],
  ] as const;

  return checks.flatMap(([problem, fails]) => (fails(text, sources) ? [problem] : []));
}

export function checkMessage(draft: WrittenMessage, rules: MessageRules): CheckedMessage {
  const text = cleanUntrustedText(draft.text, Infinity);
  const subject = rules.channel === "email" ? cleanUntrustedText(draft.subject, Infinity) : null;
  const parts = subject === null ? [text] : [text, subject];
  const problems = new Set<MessageProblem>();

  if (parts.includes("")) {
    problems.add("empty");
  }

  if (text.length > rules.maxLength || (subject ?? "").length > subjectMaxLength) {
    problems.add("too_long");
  }

  for (const problem of parts.flatMap((part) => contentProblems(part, rules))) {
    problems.add(problem);
  }

  if (rules.channel === "reply" && isUndisclosed(draft, rules)) {
    problems.add("undisclosed");
  }

  return { problems: [...problems], subject, text };
}

export function checkedReason(reason: string, sources: MessageSources): string | null {
  const text = cleanUntrustedText(reason, channelReasonMaxLength);
  return text === "" || contentProblems(text, sources).length > 0 ? null : text;
}

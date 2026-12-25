import type { SignalKind, SignalQuery, SignalSource } from "@huglead/db";
import { hostWithoutWww } from "@huglead/shared/utils";
import { createHash } from "node:crypto";
import { parseWebUrl } from "./web-url.js";

type SignalQuerySpec = SignalQuery["spec"];

export interface QueryDescription {
  kind: SignalKind;
  source: SignalSource;
  spec: SignalQuerySpec;
}

const APOSTROPHES = /['\u2018\u2019\u201B\u02BC]/g;
const TERMS = /[\p{L}\p{N}][\p{L}\p{M}\p{N}+#]*/gu;

export function competitorDomain(value: string | null): string | null {
  const trimmed = (value ?? "").trim();
  const url = parseWebUrl(trimmed.includes("://") ? trimmed : `https://${trimmed}`);
  const host = url === null ? "" : hostWithoutWww(url);

  return host.includes(".") ? host : null;
}

export function textTerms(text: string): string[] {
  const normalized = text
    .normalize("NFKC")
    .toLowerCase()
    .normalize("NFKC")
    .replace(APOSTROPHES, "");

  return Array.from(normalized.matchAll(TERMS), ([term]) => term);
}

export function containsPhrase(terms: readonly string[], phrase: readonly string[]): boolean {
  return (
    phrase.length > 0 &&
    terms.some((_, start) => phrase.every((term, offset) => terms[start + offset] === term))
  );
}

export function hasWords(text: string | null): boolean {
  return text !== null && textTerms(text).length > 0;
}

export function hashOf(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

export function queryTerms(spec: SignalQuerySpec): string[] {
  switch (spec.type) {
    case "phrase":
      return textTerms(spec.phrase).toSorted();
    case "people":
    case "jobs":
      return [spec.type, hashOf(spec)];
    case "own_posts":
    case "own_page_followers":
      return [spec.type, spec.productId, spec.linkedinUrl];
    case "own_mentions":
    case "own_followers":
      return [spec.type, spec.productId, `@${spec.xHandle}`];
    case "competitor":
      return [competitorDomain(spec.domain) ?? spec.domain];
    case "followers":
      return [competitorDomain(spec.domain) ?? spec.domain, `@${spec.xHandle}`];
  }
}

export function queryFingerprint({ kind, source, spec }: QueryDescription): string {
  return `${source}:${kind}:${queryTerms(spec).join(" ")}`;
}

export function exactFingerprint(search: QueryDescription): string {
  const { spec } = search;
  const fingerprint = queryFingerprint(search);

  switch (spec.type) {
    case "competitor":
      return `${fingerprint} ${hashOf([spec.domain, spec.linkedinUrl])}`;
    case "followers":
      return `${fingerprint} ${hashOf([spec.domain, spec.xHandle])}`;
    default:
      return fingerprint;
  }
}

export function isSameSearch(left: QueryDescription, right: QueryDescription): boolean {
  return exactFingerprint(left) === exactFingerprint(right);
}

import { repositories, type Signal } from "@huglead/db";
import { createHash } from "node:crypto";
import { hostWithoutWww, parseWebUrl } from "./web-url.js";

const LINKEDIN_HOST = "linkedin.com";
const REDDIT_HOST = "reddit.com";
const X_HOST = "x.com";
const LINKEDIN_MEMBER_PATH = /^[Ii][Nn]\/AC[ow]AA/;

const HOST_ALIASES: ReadonlyMap<string, string> = new Map([
  ["twitter.com", X_HOST],
  ["mobile.twitter.com", X_HOST],
  ["old.reddit.com", REDDIT_HOST],
  ["new.reddit.com", REDDIT_HOST],
  ["m.reddit.com", REDDIT_HOST],
]);

const PROFILE_PATH_SEGMENTS: ReadonlyMap<string, number> = new Map([
  [LINKEDIN_HOST, 2],
  [REDDIT_HOST, 2],
  [X_HOST, 1],
]);

const PERSON_PROFILE = /^https:\/\/(?:linkedin\.com\/in|x\.com)\/[^/]+$/;
const COMPANY_KEY = /^(?:company:|https:\/\/linkedin\.com\/(?!in(?:\/|$)))./;

function profileHost(url: URL): string {
  const host = hostWithoutWww(url);
  return host.endsWith(`.${LINKEDIN_HOST}`) ? LINKEDIN_HOST : (HOST_ALIASES.get(host) ?? host);
}

export function canonicalProfileUrl(url: string): string | null {
  const parsed = parseWebUrl(url);

  if (parsed === null) {
    return null;
  }

  const host = profileHost(parsed);
  const segmentCount = PROFILE_PATH_SEGMENTS.get(host);

  if (segmentCount === undefined) {
    return `https://${host}${parsed.pathname.replace(/(?<!\/)\/+$/, "")}`;
  }

  const path = parsed.pathname.split("/").filter((segment) => segment !== "");
  const isMember = host === LINKEDIN_HOST && LINKEDIN_MEMBER_PATH.test(path.join("/"));
  const segments = path
    .slice(0, segmentCount)
    .map((segment, index) => (isMember && index === 1 ? segment : segment.toLowerCase()));

  if (host === REDDIT_HOST && segments[0] === "u") {
    segments[0] = "user";
  }

  return [`https://${host}`, ...segments].join("/");
}

export function profileHash(canonicalUrl: string): string {
  return createHash("sha256").update(canonicalUrl).digest("hex");
}

export function personKey({
  authorHandle,
  authorProfileUrl,
  companyDomain,
  id,
  source,
}: Pick<Signal, "authorHandle" | "authorProfileUrl" | "companyDomain" | "id" | "source">): string {
  const profileUrl = authorProfileUrl === null ? null : canonicalProfileUrl(authorProfileUrl);

  if (profileUrl !== null) {
    return profileUrl;
  }

  const handle = authorHandle?.replace(/^@/, "").toLowerCase();

  if (handle) {
    return `${source}:${handle}`;
  }

  return companyDomain ? `company:${companyDomain}` : `signal:${id}`;
}

export function isPersonProfile(canonicalUrl: string): boolean {
  return PERSON_PROFILE.test(canonicalUrl);
}

export function isCompanyKey(key: string): boolean {
  return COMPANY_KEY.test(key);
}

export async function removedProfilesOf(profileUrls: readonly string[]): Promise<Set<string>> {
  const urls = [...new Set(profileUrls)];
  const removed = await repositories.removedPerson.findExisting(urls.map(profileHash));

  return new Set(urls.filter((url) => removed.has(profileHash(url))));
}

export async function removedAuthorsOf(
  signals: readonly Pick<Signal, "authorProfileUrl">[],
): Promise<Set<string>> {
  return removedProfilesOf(
    signals.map(({ authorProfileUrl }) => authorProfileUrl).filter((url) => url !== null),
  );
}

export async function removePerson(profileUrl: string): Promise<void> {
  const canonicalUrl = canonicalProfileUrl(profileUrl);

  if (canonicalUrl === null) {
    throw new Error("A person can only be removed by an http or https profile URL");
  }

  await repositories.removedPerson.add(profileHash(canonicalUrl));
  await repositories.lead.deleteByProfileUrl(canonicalUrl);
  await repositories.signal.deleteByAuthorProfileUrl(canonicalUrl);
  await repositories.person.deleteByProfileUrl(canonicalUrl);
}

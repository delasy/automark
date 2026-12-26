import { type HandleAuthor, repositories, type Signal, SignalSource } from "@huglead/db";
import { hostWithoutWww, isOnDomain } from "@huglead/shared/utils";
import { createHash } from "node:crypto";
import { parseWebUrl } from "./web-url.js";

const LINKEDIN_HOST = "linkedin.com";
const REDDIT_HOST = "reddit.com";
const X_HOST = "x.com";
const LINKEDIN_MEMBER_PATH = /^[Ii][Nn]\/AC[ow]AA/;
const LINKEDIN_MEMBER_ID = /^(?:urn:li:\w+:)?(AC[ow]AA[\w-]+)$/;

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

const ESCAPED_NON_ASCII = /(?:%[89a-f][\da-f])+/gi;
const NON_ASCII = /\P{ASCII}+/gu;
const PERSON_PROFILE = /^https:\/\/(?:linkedin\.com\/in|x\.com)\/[^/]+$/;
const LINKEDIN_PERSON = /^https:\/\/linkedin\.com\/in\/([^/]+)$/;
const COMPANY_KEY = /^(?:company:|https:\/\/linkedin\.com\/(?!in(?:\/|$)))./;

type AuthorFields = Pick<Signal, "authorHandle" | "authorProfileUrl" | "source">;

interface LinkedAuthor extends AuthorFields {
  authorMemberUrl?: string | null;
}

interface StoredByHandle {
  authors: HandleAuthor[];
  leadKeys: string[];
}

export interface PersonRecords {
  leads: number;
  people: number;
  signals: number;
}

function profileHost(url: URL): string {
  const host = hostWithoutWww(url);
  return isOnDomain(host, LINKEDIN_HOST) ? LINKEDIN_HOST : (HOST_ALIASES.get(host) ?? host);
}

export function decodedUrl(url: string): string {
  try {
    return decodeURIComponent(url);
  } catch {
    return url;
  }
}

function lowerCased(segment: string): string {
  return segment
    .replace(ESCAPED_NON_ASCII, (escaped) => decodedUrl(escaped))
    .toLowerCase()
    .replace(NON_ASCII, (letters) => encodeURIComponent(letters).toLowerCase());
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
    .map((segment, index) => (isMember && index === 1 ? segment : lowerCased(segment)));

  if (host === REDDIT_HOST && segments[0] === "u") {
    segments[0] = "user";
  }

  return [`https://${host}`, ...segments].join("/");
}

export function linkedInMemberUrl(identity: string): string | null {
  const memberId = LINKEDIN_MEMBER_ID.exec(identity)?.[1];
  return memberId === undefined ? null : `https://${LINKEDIN_HOST}/in/${memberId}`;
}

export function profileHash(canonicalUrl: string): string {
  return createHash("sha256").update(canonicalUrl).digest("hex");
}

function plainHandle(authorHandle: string): string {
  return authorHandle.replace(/^@/, "");
}

export function authorProfileUrlOf({
  authorHandle,
  authorProfileUrl,
  source,
}: AuthorFields): string | null {
  const profileUrl = authorProfileUrl === null ? null : canonicalProfileUrl(authorProfileUrl);

  if (profileUrl !== null || source !== SignalSource.linkedin || authorHandle === null) {
    return profileUrl;
  }

  const handleUrl = canonicalProfileUrl(
    `https://www.linkedin.com/in/${encodeURIComponent(decodedUrl(plainHandle(authorHandle)))}`,
  );
  return handleUrl !== null && LINKEDIN_PERSON.test(handleUrl) ? handleUrl : null;
}

export function personKey(signal: Pick<Signal, "companyDomain" | "id"> & AuthorFields): string {
  const { authorHandle, companyDomain, id, source } = signal;
  const profileUrl = authorProfileUrlOf(signal);

  if (profileUrl !== null) {
    return profileUrl;
  }

  const handle = plainHandle(authorHandle ?? "").toLowerCase();

  if (handle) {
    return `${source}:${handle}`;
  }

  return companyDomain ? `company:${companyDomain}` : `signal:${id}`;
}

export function isPersonProfile(canonicalUrl: string): boolean {
  return PERSON_PROFILE.test(canonicalUrl);
}

export function isLinkedInPerson(canonicalUrl: string): boolean {
  return LINKEDIN_PERSON.test(canonicalUrl);
}

export function isCompanyKey(key: string): boolean {
  return COMPANY_KEY.test(key);
}

export async function removedProfilesOf(profileUrls: readonly string[]): Promise<Set<string>> {
  const urls = [...new Set(profileUrls)];
  const removed = await repositories.removedPerson.findExisting(urls.map(profileHash));

  return new Set(urls.filter((url) => removed.has(profileHash(url))));
}

function authorLinksOf(author: LinkedAuthor): string[] {
  return [authorProfileUrlOf(author), author.authorMemberUrl ?? null].filter((url) => url !== null);
}

export async function storedByHandle(canonicalUrl: string): Promise<StoredByHandle> {
  const handle = LINKEDIN_PERSON.exec(canonicalUrl)?.[1];

  if (handle === undefined) {
    return { authors: [], leadKeys: [] };
  }

  const profile = decodedUrl(canonicalUrl);
  const unlinked = await repositories.signal.listAuthorsWithoutLink(SignalSource.linkedin);
  const authors = unlinked.filter(
    (author) => decodedUrl(authorProfileUrlOf(author) ?? "") === profile,
  );
  const handles = [
    handle,
    decodedUrl(handle),
    ...authors.map(({ authorHandle }) => plainHandle(authorHandle)),
  ];

  return {
    authors,
    leadKeys: [...new Set(handles.map((form) => `${SignalSource.linkedin}:${form.toLowerCase()}`))],
  };
}

async function addToRemovedList(canonicalUrl: string): Promise<void> {
  await repositories.removedPerson.add(profileHash(canonicalUrl));
}

export async function removePerson(profileUrl: string): Promise<PersonRecords> {
  const canonicalUrl = canonicalProfileUrl(profileUrl);

  if (canonicalUrl === null) {
    throw new Error("A person can only be removed by an http or https profile URL");
  }

  await addToRemovedList(canonicalUrl);
  const links = await repositories.signal.listConnectedProfileUrls(canonicalUrl);
  await Promise.all(links.filter((link) => link !== canonicalUrl).map(addToRemovedList));
  const deleted: PersonRecords = { leads: 0, people: 0, signals: 0 };

  for (const link of links) {
    const { authors, leadKeys } = await storedByHandle(link);
    deleted.leads += await repositories.lead.deleteByProfileUrl(link, leadKeys);
    deleted.people += await repositories.person.deleteByProfileUrl(link);
    deleted.signals += await repositories.signal.deleteByIds(authors.map(({ id }) => id));
  }

  deleted.signals += await repositories.signal.deleteByAuthorProfileUrls(links);
  return deleted;
}

export async function removedAuthorsOf(signals: readonly LinkedAuthor[]): Promise<Set<string>> {
  const authors = signals.map(authorLinksOf);
  const removed = await removedProfilesOf(authors.flat());
  const links = new Set(
    authors.filter((author) => author.some((link) => removed.has(link))).flat(),
  );

  for (const link of links) {
    if (!removed.has(link)) {
      await removePerson(link);
    }
  }

  return links;
}

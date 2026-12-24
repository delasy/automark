import { type Person, repositories, type SignalAuthor } from "@huglead/db";
import {
  authorProfileUrlOf,
  canonicalProfileUrl,
  decodedUrl,
  isLinkedInPerson,
  type PersonRecords,
  removedProfilesOf,
  storedByHandle,
} from "./person.js";

export type ConfirmProfileUrl = (profileUrl: string) => Promise<boolean>;

export interface StoredPerson {
  isRemoved: boolean;
  linkedProfiles: string[];
  names: string[];
  records: PersonRecords;
  sameNameProfiles: string[];
}

interface StoredUnderLink {
  authors: SignalAuthor[];
  leads: number;
  person: Person | null;
}

const LINKEDIN_PROFILE =
  /^https:\/\/linkedin\.com\/in\/(?!me$)(?:[\p{L}\p{M}\p{N}\p{So}\p{Pd}\p{Emoji_Modifier}_]|[\u2019\u200D](?=[\p{L}\p{So}]))+$/u;
const ESCAPED_COMMA = "%2c";
const ESCAPED_ASCII = /%[0-7]/;
const REDDIT_PROFILE = /^https:\/\/reddit\.com\/user\/(?!me$)[\w-]+$/;
const X_PROFILE =
  /^https:\/\/x\.com\/(?!(?:compose|explore|hashtag|home|i|intent|login|messages|notifications|search|settings|share|signup)$)\w+$/;

function namesLinkedInProfile(canonicalUrl: string): boolean {
  const url = canonicalUrl.replaceAll(ESCAPED_COMMA, "-");
  return !ESCAPED_ASCII.test(url) && LINKEDIN_PROFILE.test(decodedUrl(url));
}

function namesProfile(canonicalUrl: string): boolean {
  return (
    X_PROFILE.test(canonicalUrl) ||
    REDDIT_PROFILE.test(canonicalUrl) ||
    namesLinkedInProfile(canonicalUrl)
  );
}

async function profilesNamed(name: string): Promise<string[]> {
  const [authors, people] = await Promise.all([
    repositories.signal.listAuthorsByName(name),
    repositories.person.listProfileUrlsByName(name),
  ]);

  return [...authors.map(authorProfileUrlOf).filter((url) => url !== null), ...people];
}

async function storedUnder(profileUrl: string): Promise<StoredUnderLink> {
  const { authors: handleAuthors, leadKeys } = await storedByHandle(profileUrl);
  const [linkedAuthors, leads, person] = await Promise.all([
    repositories.signal.listAuthorsByProfileUrl(profileUrl),
    repositories.lead.countByProfileUrl(profileUrl, leadKeys),
    repositories.person.findByProfileUrl(profileUrl),
  ]);

  return { authors: [...linkedAuthors, ...handleAuthors], leads, person };
}

export async function findStoredPerson(
  profileUrl: string,
  typedName: string,
): Promise<StoredPerson> {
  const [links, removed] = await Promise.all([
    repositories.signal.listConnectedProfileUrls(profileUrl),
    removedProfilesOf([profileUrl]),
  ]);
  const stored = await Promise.all(links.map(storedUnder));
  const authors = stored.flatMap((link) => link.authors);
  const people = stored.map(({ person }) => person).filter((person) => person !== null);
  const storedNames = [
    ...people.map(({ name }) => name),
    ...authors.map(({ authorName }) => authorName),
  ].filter((name) => name !== null);
  const names = [...new Set(storedNames)];
  const sameName = await Promise.all((typedName ? [typedName] : names).map(profilesNamed));

  return {
    isRemoved: removed.size > 0,
    linkedProfiles: links.filter((url) => url !== profileUrl).toSorted(),
    names,
    records: {
      leads: stored.reduce((total, { leads }) => total + leads, 0),
      people: people.length,
      signals: authors.length,
    },
    sameNameProfiles: [...new Set(sameName.flat())]
      .filter((url) => !links.includes(url))
      .toSorted(),
  };
}

async function isKnown(profileUrl: string): Promise<boolean> {
  const { isRemoved, records } = await findStoredPerson(profileUrl, "");
  return isRemoved || records.leads + records.people + records.signals > 0;
}

export async function removableProfileUrl(
  link: string,
  confirm?: ConfirmProfileUrl,
): Promise<string | null> {
  const canonicalUrl = canonicalProfileUrl(link);

  if (canonicalUrl === null || namesProfile(canonicalUrl)) {
    return canonicalUrl;
  }

  if (!isLinkedInPerson(canonicalUrl)) {
    return null;
  }

  const isMeant = (await isKnown(canonicalUrl)) || (await confirm?.(canonicalUrl)) === true;
  return isMeant ? canonicalUrl : null;
}

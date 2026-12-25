import { type Product, repositories, type Signal, SignalKind } from "@huglead/db";
import { textTerms } from "../fingerprint.js";
import { canonicalProfileUrl, decodedUrl, isLinkedInPerson } from "../person.js";
import { isSameCompanyName } from "../targeting/company-name.js";
import { isStaffOf } from "./headline-jobs.js";
import { ENGAGING_KINDS } from "./lead-score.js";

export interface OwnPeople {
  companyNames: readonly string[];
  peopleNames: ReadonlySet<string>;
  profileUrls: ReadonlySet<string>;
}

type OwnPeopleProduct = Pick<Product, "name" | "organizationId" | "ownAccounts">;
type SignalAuthor = Pick<
  Signal,
  "authorHeadline" | "authorMemberUrl" | "authorName" | "authorProfileUrl" | "companyName" | "kind"
>;

const SLUG_ID = /-[\da-z]*\d[\da-z]*$/;

function canonicalUrls(urls: readonly (string | null)[]): string[] {
  return urls.flatMap((url) => (url === null ? [] : (canonicalProfileUrl(url) ?? [])));
}

function xProfile(handle: string | null): string | null {
  return handle === null ? null : `https://x.com/${handle}`;
}

function nameInProfile(profileUrl: string): string {
  const slug = decodedUrl(profileUrl.slice(profileUrl.lastIndexOf("/") + 1));
  return slug.replace(SLUG_ID, "").replaceAll("-", " ");
}

function fullName(name: string): string | null {
  const terms = textTerms(name);
  return terms.length > 1 ? terms.join(" ") : null;
}

export async function ownPeopleOf({
  name,
  organizationId,
  ownAccounts,
}: OwnPeopleProduct): Promise<OwnPeople> {
  const { companyLinkedinUrl, companyXHandle, personalLinkedinUrl, personalXHandle } = ownAccounts;
  const profiles = canonicalUrls([
    companyLinkedinUrl,
    personalLinkedinUrl,
    xProfile(companyXHandle),
    xProfile(personalXHandle),
  ]);
  const people = profiles.filter(isLinkedInPerson);
  const [members, ...connected] = await Promise.all([
    repositories.organizationMember.listForOrganization(organizationId),
    ...people.map(async (url) => repositories.signal.listConnectedProfileUrls(url)),
  ]);
  const names = [...members.map(({ user }) => user.name), ...people.map(nameInProfile)];

  return {
    companyNames: [name, companyXHandle ?? ""].filter((known) => textTerms(known).length > 0),
    peopleNames: new Set(names.map(fullName).filter((known) => known !== null)),
    profileUrls: new Set([...profiles, ...connected.flat()]),
  };
}

export function isOwnPerson(
  {
    authorHeadline,
    authorMemberUrl,
    authorName,
    authorProfileUrl,
    companyName,
    kind,
  }: SignalAuthor,
  { companyNames, peopleNames, profileUrls }: OwnPeople,
): boolean {
  const name = ENGAGING_KINDS.has(kind) ? fullName(authorName ?? "") : null;
  const isKnown =
    (name !== null && peopleNames.has(name)) ||
    canonicalUrls([authorMemberUrl, authorProfileUrl]).some((url) => profileUrls.has(url));

  return (
    isKnown ||
    (kind === SignalKind.engaging_own &&
      companyNames.some(
        (company) =>
          isSameCompanyName(companyName ?? "", company) ||
          isStaffOf(authorHeadline, textTerms(company)),
      ))
  );
}

import { productLimits } from "@huglead/shared/constants";
import type { CompanyMatchDto, ProductDto } from "@huglead/shared/dtos";
import {
  cleanUntrustedText,
  companyAddress,
  hostWithoutWww,
  isOnDomain,
} from "@huglead/shared/utils";
import type { CompanyXAccountQuery } from "@huglead/shared/validators";
import { companyNameKey } from "./legal-forms";
import { limitNotice } from "./typed-values";

const { MAX_ITEMS } = productLimits.competitors;

export type Competitor = ProductDto["competitors"][number];

export type OwnCompany = Pick<ProductDto, "ownAccounts" | "website">;

export type CompetitorLink = "linkedin" | "x";

export type CompetitorAddition =
  | { competitors: Competitor[]; name: string; problem: null; type: "account" | "company" | "page" }
  | { competitors: null; problem: string };

function cleanName(text: string): string {
  return cleanUntrustedText(text.replace(/\s+/g, " "), productLimits.name.MAX_LENGTH).trimEnd();
}

function decodedUnlessMalformed(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

function pageName(linkedinUrl: string): string {
  const page = linkedinUrl.slice(linkedinUrl.lastIndexOf("/") + 1);
  return cleanName(decodedUnlessMalformed(page).replaceAll("-", " ")) || cleanName(page);
}

export function typedCompetitor(text: string): Competitor | null {
  const address = companyAddress(text);
  const name = cleanName(text);

  if (address === null) {
    return name === "" ? null : { name, domain: null, linkedinUrl: null, xHandle: null };
  }

  switch (address.type) {
    case "linkedin": {
      const { linkedinUrl } = address;
      const isTooLong = linkedinUrl.length > productLimits.account.MAX_LENGTH;
      return isTooLong ? null : foundCompetitor({ linkedinUrl, name: pageName(linkedinUrl) });
    }
    case "website": {
      const { domain } = address;
      const isBare = name.toLowerCase() === domain;
      return { name: isBare ? name : cleanName(domain), domain, linkedinUrl: null, xHandle: null };
    }
    case "unusable":
      return null;
  }
}

export function foundCompetitor({
  linkedinUrl,
  name,
}: Pick<CompanyMatchDto, "linkedinUrl" | "name">): Competitor {
  return { name, domain: null, linkedinUrl, xHandle: null };
}

function isSame(left: string | null, right: string | null): boolean {
  return left !== null && left === right;
}

function isOther(left: string | null, right: string | null): boolean {
  return left !== null && right !== null && left !== right;
}

function isSameCompany(left: Competitor, right: Competitor): boolean {
  if (isSame(left.linkedinUrl, right.linkedinUrl) || isSame(left.domain, right.domain)) {
    return true;
  }

  return (
    !isOther(left.linkedinUrl, right.linkedinUrl) &&
    !isOther(left.domain, right.domain) &&
    companyNameKey(left.name) === companyNameKey(right.name)
  );
}

function withLink(
  competitors: readonly Competitor[],
  known: Competitor,
  link: Partial<Pick<Competitor, "linkedinUrl" | "xHandle">>,
): Pick<Extract<CompetitorAddition, { problem: null }>, "competitors" | "name" | "problem"> {
  return {
    competitors: competitors.map((competitor) =>
      competitor === known ? { ...known, ...link } : competitor,
    ),
    name: known.name,
    problem: null,
  };
}

function isOwnCompany({ domain, linkedinUrl }: Competitor, own: OwnCompany | null): boolean {
  const website = own?.website ?? null;
  const isOwnWebsite =
    website !== null && domain !== null && isOnDomain(domain, hostWithoutWww(new URL(website)));

  return isOwnWebsite || isSame(linkedinUrl, own?.ownAccounts.companyLinkedinUrl ?? null);
}

export function withCompetitor(
  competitors: readonly Competitor[],
  added: Competitor | null,
  own: OwnCompany | null,
  completing?: Competitor,
): CompetitorAddition {
  if (added === null) {
    return {
      competitors: null,
      problem: "Use the company's own website, or a page such as linkedin.com/company/acme.",
    };
  }

  if (isOwnCompany(added, own)) {
    return { competitors: null, problem: "That's your own company." };
  }

  const known =
    competitors.find(({ linkedinUrl }) => isSame(linkedinUrl, added.linkedinUrl)) ??
    completing ??
    competitors.find((competitor) => isSameCompany(competitor, added));

  if (known !== undefined) {
    return known.linkedinUrl === null && added.linkedinUrl !== null
      ? { ...withLink(competitors, known, { linkedinUrl: added.linkedinUrl }), type: "page" }
      : { competitors: null, problem: `You already have "${known.name}".` };
  }

  return competitors.length >= MAX_ITEMS
    ? { competitors: null, problem: limitNotice(MAX_ITEMS) }
    : { competitors: [...competitors, added], name: added.name, problem: null, type: "company" };
}

export function withXAccount(
  competitors: readonly Competitor[],
  known: Competitor,
  xHandle: string,
  own: OwnCompany | null,
): CompetitorAddition {
  const isTaken = (handle: string | null | undefined) =>
    handle?.toLowerCase() === xHandle.toLowerCase();

  if (isTaken(own?.ownAccounts.companyXHandle) || isTaken(own?.ownAccounts.personalXHandle)) {
    return { competitors: null, problem: "That's your own X account." };
  }

  const other = competitors.find((competitor) => isTaken(competitor.xHandle));

  return other === undefined
    ? { ...withLink(competitors, known, { xHandle }), type: "account" }
    : { competitors: null, problem: `That's the X account of "${other.name}".` };
}

export function typedCompetitorProblem(
  competitors: readonly Competitor[],
  text: string,
  own: OwnCompany | null,
): string | null {
  return cleanName(text) === ""
    ? null
    : withCompetitor(competitors, typedCompetitor(text), own).problem;
}

export function withTypedCompetitor(
  competitors: readonly Competitor[],
  text: string,
  own: OwnCompany | null,
): Competitor[] {
  return withCompetitor(competitors, typedCompetitor(text), own).competitors ?? [...competitors];
}

export function competitorAddress({ domain, linkedinUrl, name }: Competitor): string | null {
  const address = domain ?? linkedinUrl?.replace("https://", "") ?? null;
  return address === name.toLowerCase() ? null : address;
}

export function competitorKeys(competitors: readonly Competitor[]): string[] {
  const repeats = new Map<string, number>();

  return competitors.map(({ domain, name }) => {
    const company = `${domain ?? ""} ${name}`;
    const repeat = repeats.get(company) ?? 0;
    repeats.set(company, repeat + 1);
    return `${company} ${String(repeat)}`;
  });
}

export function companyPageQuery({ domain, name }: Competitor): string {
  if (companyAddress(name) === null || domain === null) {
    return name;
  }

  const labels = domain.split(".").slice(0, -1);
  return labels.toSorted((left, right) => right.length - left.length)[0] ?? domain;
}

export function xAccountQuery({ domain, linkedinUrl, name }: Competitor): CompanyXAccountQuery {
  return {
    name,
    ...(domain === null ? {} : { domain }),
    ...(linkedinUrl === null ? {} : { linkedinUrl }),
  };
}

export const missingLinkText: Readonly<Record<CompetitorLink, string>> = {
  linkedin: "Not watched on LinkedIn without its page.",
  x: "Not watched on X without its account.",
};

export function missingLinks(
  { domain, linkedinUrl, xHandle }: Competitor,
  own: Pick<ProductDto, "onboardingStep"> | null,
): CompetitorLink[] {
  const isLookedUpLater =
    linkedinUrl === null && xHandle === null && domain !== null && own?.onboardingStep !== null;

  if (isLookedUpLater) {
    return [];
  }

  return [
    ...(linkedinUrl === null ? (["linkedin"] as const) : []),
    ...(xHandle === null ? (["x"] as const) : []),
  ];
}

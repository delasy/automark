import { productLimits } from "@huglead/shared/constants";
import type { CompanyMatchDto, ProductDto } from "@huglead/shared/dtos";
import { cleanUntrustedText, companyAddress, hostWithoutWww } from "@huglead/shared/utils";
import { companyNameKey } from "./legal-forms";
import { limitNotice } from "./typed-values";

const { MAX_ITEMS } = productLimits.competitors;

export type Competitor = ProductDto["competitors"][number];

export type OwnCompany = Pick<ProductDto, "ownAccounts" | "website">;

export type CompetitorAddition =
  | { competitors: Competitor[]; name: string; problem: null }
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

function isOwnCompany({ domain, linkedinUrl }: Competitor, own: OwnCompany | null): boolean {
  const website = own?.website ?? null;
  const isOwnWebsite =
    website !== null &&
    domain !== null &&
    `.${domain}`.endsWith(`.${hostWithoutWww(new URL(website))}`);

  return isOwnWebsite || isSame(linkedinUrl, own?.ownAccounts.companyLinkedinUrl ?? null);
}

export function withCompetitor(
  competitors: readonly Competitor[],
  added: Competitor | null,
  own: OwnCompany | null,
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

  const known = competitors.find((competitor) => isSameCompany(competitor, added));

  if (known !== undefined) {
    return { competitors: null, problem: `You already have "${known.name}".` };
  }

  return competitors.length >= MAX_ITEMS
    ? { competitors: null, problem: limitNotice(MAX_ITEMS) }
    : { competitors: [...competitors, added], name: added.name, problem: null };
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

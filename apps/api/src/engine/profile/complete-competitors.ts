import { type Product, repositories } from "@huglead/db";
import { claimPlaces } from "../../lib/claim-places.js";
import { competitorDomain } from "../fingerprint.js";
import { profileHash } from "../person.js";
import { isSameCompanyName } from "../targeting/company-name.js";
import { lookUpCompanyDomain, lookUpCompetitorPages } from "./competitors.js";
import { profileConstants } from "./constants.js";

type Competitor = Product["competitors"][number];
type FoundCompetitor = Competitor & { domain: string };

function lacksPages({ linkedinUrl, xHandle }: Pick<Competitor, "linkedinUrl" | "xHandle">) {
  return linkedinUrl === null && xHandle === null;
}

async function domainOf({ domain, name }: Competitor, productId: string): Promise<string | null> {
  return domain ?? lookUpCompanyDomain(name, productId, isSameCompanyName);
}

async function findPages(
  competitor: Competitor,
  { id: productId, url }: Product,
): Promise<FoundCompetitor | null> {
  const domain = await domainOf(competitor, productId);

  if (domain === null || domain === competitorDomain(url)) {
    return null;
  }

  const pages = await lookUpCompetitorPages(domain, productId);

  return pages === null || lacksPages(pages)
    ? null
    : { ...competitor, domain, linkedinUrl: pages.linkedinUrl, xHandle: pages.xHandle };
}

function isSameCompany({ domain, linkedinUrl }: Competitor, found: FoundCompetitor): boolean {
  return domain === found.domain || (linkedinUrl !== null && linkedinUrl === found.linkedinUrl);
}

async function mayLookUp({ competitors, id }: Product): Promise<boolean> {
  const names = profileHash(JSON.stringify(competitors.map(({ name }) => name)));
  const limit = {
    ...profileConstants.competitorLookups,
    key: `engine:competitor-pages:${id}:${names}`,
  };

  return (await claimPlaces([limit], { id })) !== null;
}

export async function completeCompetitors(product: Product): Promise<Product | null> {
  const competitors = [...product.competitors];

  if (!competitors.some(lacksPages) || !(await mayLookUp(product))) {
    return product;
  }

  const found = await Promise.all(
    competitors.map(async (competitor) =>
      lacksPages(competitor) ? findPages(competitor, product) : null,
    ),
  );

  for (const [index, competitor] of found.entries()) {
    if (
      competitor !== null &&
      !competitors.toSpliced(index, 1).some((other) => isSameCompany(other, competitor))
    ) {
      competitors.splice(index, 1, competitor);
    }
  }

  const isStored = await repositories.product.saveProgress(product, { competitors });
  return isStored ? { ...product, competitors } : null;
}

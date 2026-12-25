import { type Product, repositories } from "@huglead/db";
import { limits } from "@huglead/shared/constants";
import { derivedUuid } from "../../lib/idempotency.js";
import { findByWebsite, type TeamWebsite } from "./website.js";

interface WantedProduct {
  description: string | undefined;
  site: TeamWebsite;
  teamId: string;
}

type ProductResult =
  { outcome: "created" | "found"; product: Product } | { outcome: "limit_reached"; product: null };

const CREATE_TRIES = 10;

function freeProductId(derivedId: string, products: readonly Product[]): string {
  const taken = new Set(products.map(({ id }) => id));
  let id = derivedId;

  while (taken.has(id)) {
    id = derivedUuid("product:next", id);
  }

  return id;
}

export async function findOrCreateProduct({
  description,
  site,
  teamId,
}: WantedProduct): Promise<ProductResult> {
  const { name, productId, url } = site;
  const limit = limits.MAX_PRODUCTS_PER_TEAM;

  for (let attempt = 0; attempt < CREATE_TRIES; attempt += 1) {
    const products = await repositories.product.listByTeamId(teamId);
    const known = findByWebsite(products, site);

    if (known !== undefined) {
      return { outcome: "found", product: known };
    }

    if (products.length >= limit) {
      return { outcome: "limit_reached", product: null };
    }

    const id = freeProductId(productId, products);
    const isCreated = await repositories.product.createWithinLimit(
      { id, teamId, url, name, description },
      { knownUrls: products.flatMap((product) => product.url ?? []), limit },
    );
    const product = isCreated ? await repositories.product.findByIdAndTeamId(id, teamId) : null;

    if (product !== null) {
      return { outcome: "created", product };
    }
  }

  throw new Error(`No product could be added for team ${teamId}`);
}

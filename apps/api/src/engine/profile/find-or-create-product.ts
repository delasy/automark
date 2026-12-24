import { type Product, type ProductStatus, repositories } from "@huglead/db";
import { limits } from "@huglead/shared/constants";
import { slugFromName, slugWithSuffix } from "@huglead/shared/utils";
import { derivedUuid } from "../../lib/idempotency.js";
import { findTeamProduct } from "./team-product.js";
import { storedWebsite, type TeamWebsite } from "./website.js";

interface WantedProduct {
  description: string | undefined;
  site: TeamWebsite;
  status: ProductStatus;
  teamId: string;
}

interface FoundProduct {
  created: boolean;
  product: Product;
}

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
  site: { name, productId, url },
  status,
  teamId,
}: WantedProduct): Promise<FoundProduct | null> {
  const nameSlug = slugFromName(name);
  let slug = nameSlug;

  for (let attempt = 0; attempt < CREATE_TRIES; attempt += 1) {
    const products = await repositories.product.listByTeamId(teamId);
    const known = products.find((product) => storedWebsite(product)?.productId === productId);

    if (known !== undefined) {
      return { created: false, product: known };
    }

    const id = freeProductId(productId, products);
    const creation = await repositories.product.createWithinLimit(
      { id, teamId, url, slug, name, description, status },
      limits.MAX_PRODUCTS_PER_TEAM,
    );

    if (creation === "created") {
      return { created: true, product: await findTeamProduct(teamId, id) };
    }

    if (creation === "limit_reached") {
      return null;
    }

    if (creation === "slug_taken") {
      slug = slugWithSuffix(nameSlug);
    }
  }

  throw new Error(`No product could be added for team ${teamId}`);
}

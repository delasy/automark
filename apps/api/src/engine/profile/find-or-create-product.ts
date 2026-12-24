import { type Product, type ProductStatus, repositories } from "@huglead/db";
import { limits } from "@huglead/shared/constants";
import { slugFromName, slugWithSuffix } from "@huglead/shared/utils";
import { randomUUID } from "node:crypto";
import { derivedUuid } from "../../lib/idempotency.js";
import { slugAvailability } from "../../lib/slug-availability.js";
import { findByWebsite, type TeamWebsite } from "./website.js";

interface WantedProduct {
  description: string | undefined;
  name: string;
  site: TeamWebsite | null;
  slug?: string;
  status: ProductStatus;
  teamId: string;
}

type ProductResult =
  | { outcome: "created" | "found"; product: Product }
  | { outcome: "limit_reached" | "slug_taken"; product: null };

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
  name,
  site,
  slug: wantedSlug,
  status,
  teamId,
}: WantedProduct): Promise<ProductResult> {
  const plainSlug = wantedSlug ?? slugFromName(name);
  const limit = limits.MAX_PRODUCTS_PER_TEAM;

  for (let attempt = 0; attempt < CREATE_TRIES; attempt += 1) {
    const products = await repositories.product.listByTeamId(teamId);
    const known = site === null ? undefined : findByWebsite(products, site);

    if (known !== undefined) {
      return { outcome: "found", product: known };
    }

    if (products.length >= limit) {
      return { outcome: "limit_reached", product: null };
    }

    const { available } = await slugAvailability(plainSlug, (slug) =>
      repositories.product.isSlugTaken(slug),
    );

    if (!available && wantedSlug !== undefined) {
      return { outcome: "slug_taken", product: null };
    }

    const id = site === null ? randomUUID() : freeProductId(site.productId, products);
    const slug = available ? plainSlug : slugWithSuffix(plainSlug);
    const isCreated = await repositories.product.createWithinLimit(
      { id, teamId, url: site?.url, slug, name, description, status },
      { knownUrls: products.flatMap(({ url }) => url ?? []), limit },
    );
    const product = isCreated ? await repositories.product.findByIdAndTeamId(id, teamId) : null;

    if (product !== null) {
      return { outcome: "created", product };
    }
  }

  throw new Error(`No product could be added for team ${teamId}`);
}

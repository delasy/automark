import { type Product, type ProductUpdate, repositories } from "@huglead/db";
import { errors, httpStatus } from "@huglead/shared/constants";
import type { UpdateProductBody } from "@huglead/shared/validators";
import { HTTPException } from "hono/http-exception";
import { publicWebsite } from "../engine/profile/public-website.js";
import {
  findByWebsite,
  isNamedAfterHost,
  teamWebsite,
  type TeamWebsite,
} from "../engine/profile/website.js";

type ProductConflict = "PRODUCT_BUILDING" | "PRODUCT_WEBSITE_TAKEN";

const UPDATE_TRIES = 10;

const WEBSITE_REFUSALS = {
  not_found: errors.WEBSITE_NOT_FOUND,
  not_public: errors.WEBSITE_NOT_PUBLIC,
} as const;

function conflict(message: ProductConflict): HTTPException {
  return new HTTPException(httpStatus.CONFLICT, { message });
}

async function requireWebsite(
  teamId: string,
  website: string,
  hasDescription: boolean,
): Promise<TeamWebsite> {
  const checked = await publicWebsite(website, hasDescription);

  if (!checked.ok) {
    throw new HTTPException(httpStatus.BAD_REQUEST, { message: WEBSITE_REFUSALS[checked.refusal] });
  }

  return teamWebsite(teamId, checked.url);
}

export class ProductService {
  public async findOldestOfTeam(teamId: string): Promise<Product | null> {
    const [oldest] = await repositories.product.listByTeamId(teamId);
    return oldest ?? null;
  }

  public async updateOldestOfTeam(teamId: string, changes: UpdateProductBody): Promise<Product> {
    let product = await this.findOldestOfTeam(teamId);

    for (let attempt = 0; attempt < UPDATE_TRIES; attempt += 1) {
      if (product === null) {
        throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
      }

      const updated = await this.updateIfUnchanged(product, changes);

      if (updated !== null) {
        return updated;
      }

      product = await repositories.product.findByIdAndTeamId(product.id, teamId);
    }

    throw new Error(`The product of team ${teamId} kept changing`);
  }

  private async updateIfUnchanged(
    product: Product,
    changes: UpdateProductBody,
  ): Promise<Product | null> {
    if (product.status === "building") {
      throw conflict(errors.PRODUCT_BUILDING);
    }

    return repositories.product.updateIfUnchanged(product, {
      ...(await this.websiteAndName(product, changes)),
      description: changes.description,
      offer: changes.offer,
      icp: changes.idealCustomer,
      voice: changes.voice,
      painPoints: changes.painPoints,
      exclusions: changes.exclusions,
      industry: changes.industry,
      keyFeatures: changes.keyFeatures,
      socialProof: changes.socialProof,
    });
  }

  private async websiteAndName(
    product: Product,
    { description = product.description, name, website }: UpdateProductBody,
  ): Promise<Pick<ProductUpdate, "name" | "url">> {
    if (website === undefined || website === null) {
      return { name, url: website };
    }

    const { id: productId, teamId } = product;
    const site = await requireWebsite(teamId, website, description !== null);
    const products = await repositories.product.listByTeamId(teamId);
    const others = products.filter(({ id }) => id !== productId);

    if (findByWebsite(others, site) !== undefined) {
      throw conflict(errors.PRODUCT_WEBSITE_TAKEN);
    }

    return { name: name ?? (isNamedAfterHost(product) ? site.name : undefined), url: site.url };
  }
}

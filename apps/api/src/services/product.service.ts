import { type Product, type ProductUpdate, repositories } from "@huglead/db";
import { errors, httpStatus, type OnboardingStep } from "@huglead/shared/constants";
import type { UpdateProductBody } from "@huglead/shared/validators";
import { HTTPException } from "hono/http-exception";
import { enqueue } from "../engine/enqueue.js";
import { publicWebsite } from "../engine/profile/public-website.js";
import {
  isNamedAfterHost,
  organizationWebsite,
  type OrganizationWebsite,
} from "../engine/profile/website.js";

const UPDATE_TRIES = 10;

const WEBSITE_REFUSALS = {
  not_found: errors.WEBSITE_NOT_FOUND,
  not_public: errors.WEBSITE_NOT_PUBLIC,
} as const;

async function requireWebsite(
  organizationId: string,
  website: string,
  hasDescription: boolean,
): Promise<OrganizationWebsite> {
  const checked = await publicWebsite(website, hasDescription);

  if (!checked.ok) {
    throw new HTTPException(httpStatus.BAD_REQUEST, { message: WEBSITE_REFUSALS[checked.refusal] });
  }

  return organizationWebsite(organizationId, checked.url);
}

async function requireChangeableWebsite(
  { id, url }: Product,
  newUrl: string | null,
): Promise<void> {
  if (url === newUrl) {
    return;
  }

  const access = await repositories.engineAccess.ofProduct(id);

  if (access?.hasNeverPaid === true) {
    throw new HTTPException(httpStatus.PAYMENT_REQUIRED, {
      message: errors.ORGANIZATION_ACCESS_RESTRICTED,
    });
  }
}

export class ProductService {
  public async saveOnboardingStep(organizationId: string, step: OnboardingStep): Promise<void> {
    await repositories.product.saveOnboardingStep(organizationId, step);
  }

  public async updateOfOrganization(
    organizationId: string,
    changes: UpdateProductBody,
  ): Promise<Product> {
    let product = await repositories.product.findByOrganizationId(organizationId);

    for (let attempt = 0; attempt < UPDATE_TRIES; attempt += 1) {
      if (product === null) {
        throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
      }

      const updated = await this.updateIfUnchanged(product, changes);

      if (updated !== null) {
        if (changes.trackedEvents !== undefined) {
          await enqueue({ type: "events.plan", productId: updated.id });
        }

        return updated;
      }

      product = await repositories.product.findByOrganizationId(organizationId);
    }

    throw new Error(`The product of organization ${organizationId} kept changing`);
  }

  private async updateIfUnchanged(
    product: Product,
    changes: UpdateProductBody,
  ): Promise<Product | null> {
    if (product.status === "building") {
      throw new HTTPException(httpStatus.CONFLICT, { message: errors.PRODUCT_BUILDING });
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
      trackedEvents: changes.trackedEvents,
    });
  }

  private async websiteAndName(
    product: Product,
    { description = product.description, name, website }: UpdateProductBody,
  ): Promise<Pick<ProductUpdate, "name" | "url">> {
    if (website === undefined) {
      return { name };
    }

    if (website === null) {
      await requireChangeableWebsite(product, null);
      return { name, url: null };
    }

    const site = await requireWebsite(product.organizationId, website, description !== null);
    await requireChangeableWebsite(product, site.url);

    return { name: name ?? (isNamedAfterHost(product) ? site.name : undefined), url: site.url };
  }
}

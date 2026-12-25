import { type Product, repositories } from "@huglead/db";
import * as z from "zod";
import { ToolError, type ToolResult } from "../tools/define-tool.js";
import { profileConstants } from "./constants.js";
import { liveOf, watchedCompetitor } from "./searches.js";

export const productIdSchema = z
  .string()
  .optional()
  .describe(
    "The product_id from an earlier answer. An organization has one product, so leave it out.",
  );

export const NO_PRODUCT = {
  status: "no_product",
  next_step: "Ask the founder for the website of their product, then call set_product with it.",
} as const;

export function isBuildStalled({ status, updatedAt }: Product): boolean {
  return (
    status === "building" &&
    Date.now() - updatedAt.getTime() >= profileConstants.buildStalledAfterMs
  );
}

export function needsDescription(product: Product): boolean {
  return product.status === "needs_description" || isBuildStalled(product);
}

export function askForDescription({ name, url }: Product): string {
  return url === null
    ? `Ask the founder for the website of the product "${name}", then call set_product with it.`
    : `Ask the founder what ${url} sells and to whom, then call set_product with the same website and that description.`;
}

export function profileOf(product: Product) {
  return {
    name: product.name,
    offer: product.offer,
    ideal_customer: product.icp,
    pain_points: product.painPoints,
    exclusions: product.exclusions,
    voice: product.voice,
    competitors: product.competitors.map(({ domain, linkedinUrl, name, xHandle }) => ({
      name,
      domain,
      linkedin_url: linkedinUrl,
      x_handle: xHandle,
    })),
  };
}

async function watchedBy({ competitors, id }: Product) {
  const live = liveOf(await repositories.productQuery.listByProductId(id));

  return {
    phrases: live.flatMap(({ leadCount, query: { kind, source, spec } }) =>
      spec.type === "phrase" ? [{ phrase: spec.phrase, source, kind, leads_found: leadCount }] : [],
    ),
    competitors: competitors.map(({ domain, name }) => {
      const searches = live.filter((search) => watchedCompetitor(search) === domain);

      return {
        name,
        domain,
        leads_found: searches.reduce((total, { leadCount }) => total + leadCount, 0),
        watched: searches.length > 0,
      };
    }),
  };
}

export async function productAnswer(product: Product): Promise<ToolResult> {
  const { id: product_id, status, url: website } = product;

  if (isBuildStalled(product)) {
    return {
      status: "delayed",
      product_id,
      next_step:
        website === null
          ? `This is taking too long. ${askForDescription(product)}`
          : "This is taking too long. Ask the founder for a short description of the product, then call set_product again with the same website and that description.",
    };
  }

  switch (status) {
    case "building":
      return {
        status: "working",
        product_id,
        check_again_in_seconds: profileConstants.checkAgainSeconds,
        next_step:
          "Tell the founder that reading the website takes a minute or two, then call get_product.",
      };
    case "needs_description":
      return {
        status,
        product_id,
        website,
        next_step:
          website === null
            ? `Huglead does not know enough about the product yet. ${askForDescription(product)}`
            : "Huglead does not know enough about the product yet. Ask the founder for two or three sentences: what the product does, who it is for and what people use today. Then call set_product with the same website and that text as the description.",
      };
    case "ready":
      return {
        status,
        product_id,
        website,
        profile: profileOf(product),
        watching: await watchedBy(product),
        next_step:
          "Show the founder the profile and what is watched, and ask what to correct, with update_product or update_tracking. The first leads come through list_leads.",
      };
    case "paused":
      return {
        status,
        product_id,
        website,
        profile: profileOf(product),
        watching: await watchedBy(product),
        next_step: "Tell the founder that no new leads arrive while the product is paused.",
      };
  }
}

export function productNotFound(): ToolError {
  return new ToolError(
    "not_found",
    "There is no product with this product_id. Call get_product without one to see the product.",
  );
}

export async function productOf(
  organizationId: string,
  productId: string | undefined,
): Promise<Product | null> {
  const product = await repositories.product.findByOrganizationId(organizationId);

  if (productId !== undefined && product?.id !== productId) {
    throw productNotFound();
  }

  return product;
}

export async function findOrganizationProduct(
  organizationId: string,
  productId: string,
): Promise<Product> {
  const product = await productOf(organizationId, productId);

  if (product === null) {
    throw productNotFound();
  }

  return product;
}

export async function answerForProduct(
  organizationId: string,
  productId: string | undefined,
  answer: (product: Product) => Promise<ToolResult>,
): Promise<ToolResult> {
  const product = await productOf(organizationId, productId);
  return product === null ? NO_PRODUCT : answer(product);
}

export async function changeProduct(
  organizationId: string,
  productId: string | undefined,
  change: (product: Product) => Promise<ToolResult>,
): Promise<ToolResult> {
  return answerForProduct(organizationId, productId, async (product) =>
    product.status === "ready" ? change(product) : productAnswer(product),
  );
}

import { type Product, repositories } from "@huglead/db";
import { defaultTrackedEvents } from "@huglead/shared/constants";
import type { OwnAccountName, SetupIssue } from "@huglead/shared/dtos";
import * as z from "zod";
import { setupIssueOf } from "../preview/setup-failure.js";
import { ToolError, type ToolResult } from "../tools/define-tool.js";
import { profileConstants } from "./constants.js";
import { keywordsWithoutRoom } from "./keyword-room.js";
import {
  competitorKey,
  isBuyerSearch,
  isChosenKeyword,
  liveOf,
  watchedCompetitor,
} from "./searches.js";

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

const COULD_NOT_READ =
  "Huglead could not read the website: it may be offline or block visitors. Say so to the founder.";
const KNOWS_TOO_LITTLE = "Huglead does not know enough about the product yet.";

export const SETUP_DELAYED_STEP =
  "Tell the founder that setup is taking longer than it should, that the problem is on Huglead's side and not with their details, and that it goes on by itself. Do not ask for a description. Check again in an hour.";

function askForDescription({ name, url }: Product): string {
  return url === null
    ? `Ask the founder for the website of the product "${name}", then call set_product with it. If there is none, ask what the product does, who it is for and what people use today, then call set_product with only that description.`
    : `Ask the founder what ${url} sells and to whom, then call set_product with the same website and that description.`;
}

function whyDescribe(issue: SetupIssue | null): string {
  return issue === "unreadable_website" ? COULD_NOT_READ : KNOWS_TOO_LITTLE;
}

export function askWithReason(product: Product, issue: SetupIssue | null): string {
  return `${whyDescribe(issue)} ${askForDescription(product)}`;
}

export function companyOf(product: Product) {
  return {
    name: product.name,
    industry: product.industry,
    description: product.description,
    key_features: product.keyFeatures,
    social_proof: product.socialProof,
    pain_points: product.painPoints,
    campaign_goal: product.campaignGoal,
    tone: product.tone,
  };
}

export function targetingOf(product: Product) {
  return {
    offer: product.offer,
    ideal_customer: product.icp,
    target_titles: product.targetTitles,
    target_industries: product.targetIndustries,
    target_locations: product.targetLocations,
    target_company_types: product.targetCompanyTypes,
    target_company_sizes: product.targetCompanySizes,
    exclusions: product.exclusions,
    tracked_events: product.trackedEvents ?? defaultTrackedEvents,
    keywords: product.keywords,
    competitors: product.competitors.map(({ domain, linkedinUrl, name, xHandle }) => ({
      name,
      domain,
      linkedin_url: linkedinUrl,
      x_handle: xHandle,
    })),
  };
}

export function profileOf(product: Product) {
  const { competitors, exclusions, ideal_customer, offer } = targetingOf(product);
  const { name, pain_points } = companyOf(product);

  return {
    name,
    offer,
    ideal_customer,
    pain_points,
    exclusions,
    voice: product.voice,
    competitors,
  };
}

export function wholeProfileOf(product: Product) {
  return { ...companyOf(product), voice: product.voice, ...targetingOf(product) };
}

const accountFields = {
  companyLinkedinUrl: "company_linkedin_url",
  companyXHandle: "company_x_handle",
  personalLinkedinUrl: "personal_linkedin_url",
  personalXHandle: "personal_x_handle",
} as const satisfies Record<OwnAccountName, string>;

function ownAccountsOf({ ownAccounts: { confirmed, ...accounts } }: Product) {
  return {
    company_linkedin_url: accounts.companyLinkedinUrl,
    company_x_handle: accounts.companyXHandle,
    personal_linkedin_url: accounts.personalLinkedinUrl,
    personal_x_handle: accounts.personalXHandle,
    confirmed: confirmed.map((name) => accountFields[name]),
  };
}

export const FOUND_ACCOUNTS =
  "An account in own_accounts that is not in its confirmed list was only found, and is not read until the founder says yes to it: ask, and save it with update_product only then.";

export const NOT_WATCHED =
  "When keywords_without_room is not empty, tell the founder which keywords are not searched for on which source, and that removing another keyword or watched phrase there makes room. A competitor without a linkedin_url is not watched on LinkedIn, and one without an x_handle is not watched on X: ask the founder for its page or account, and never guess it.";

async function watchedBy(product: Product, before: Product) {
  const { competitors, id } = product;
  const subscriptions = (await repositories.productQuery.listByProductId(id)).filter(
    ({ query }) =>
      !isBuyerSearch(query) || !isChosenKeyword(before, query) || isChosenKeyword(product, query),
  );
  const live = liveOf(subscriptions);

  return {
    keywords_without_room: await keywordsWithoutRoom(product, subscriptions),
    phrases: live.flatMap(({ leadCount, query: { kind, source, spec } }) =>
      spec.type === "phrase" ? [{ phrase: spec.phrase, source, kind, leads_found: leadCount }] : [],
    ),
    competitors: competitors.map((competitor) => {
      const key = competitorKey(competitor);
      const searches = live.filter((search) => watchedCompetitor(search) === key);

      return {
        name: competitor.name,
        domain: competitor.domain,
        leads_found: searches.reduce((total, { leadCount }) => total + leadCount, 0),
        watched: searches.length > 0,
      };
    }),
  };
}

export async function productAnswer(
  product: Product,
  before: Product = product,
): Promise<ToolResult> {
  const { id: product_id, status, url: website } = product;
  const issue = await setupIssueOf(product);

  if (issue === "delayed") {
    return { status: issue, product_id, next_step: SETUP_DELAYED_STEP };
  }

  switch (status) {
    case "building":
      return {
        status: "working",
        product_id,
        check_again_in_seconds: profileConstants.checkAgainSeconds,
        next_step:
          "Tell the founder that writing the profile takes a minute or two, then call get_product.",
      };
    case "needs_description":
      return {
        status,
        product_id,
        website,
        next_step:
          website === null
            ? askWithReason(product, issue)
            : `${whyDescribe(issue)} Ask the founder for two or three sentences: what the product does, who it is for and what people use today. Then call set_product with the same website and that text as the description.`,
      };
    case "ready":
      return {
        status,
        product_id,
        website,
        profile: wholeProfileOf(product),
        own_accounts: ownAccountsOf(product),
        watching: await watchedBy(product, before),
        next_step: `Show the founder the profile and what is watched, and ask what to correct, with update_product or update_tracking. ${NOT_WATCHED} ${FOUND_ACCOUNTS} The first leads come through list_leads.`,
      };
    case "paused":
      return {
        status,
        product_id,
        website,
        profile: wholeProfileOf(product),
        watching: await watchedBy(product, before),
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

export async function findOrganizationProduct(
  organizationId: string,
  productId: string,
): Promise<Product> {
  const product = await repositories.product.findByOrganizationId(organizationId);

  if (product?.id !== productId) {
    throw productNotFound();
  }

  return product;
}

export async function productOf(
  organizationId: string,
  productId: string | undefined,
): Promise<Product | null> {
  return productId === undefined
    ? repositories.product.findByOrganizationId(organizationId)
    : findOrganizationProduct(organizationId, productId);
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

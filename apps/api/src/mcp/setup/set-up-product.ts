import { type OrganizationWithViewerAccess, type Product, repositories } from "@huglead/db";
import { companyOf } from "../../engine/profile/organization-product.js";
import { publicWebsite } from "../../engine/profile/public-website.js";
import { isAtWebsite, organizationWebsite } from "../../engine/profile/website.js";
import { ToolError, type ToolResult } from "../../engine/tools/define-tool.js";
import { setProductInput, websiteRefusals } from "../../engine/tools/set-product.tool.js";
import { toProductChanges } from "../../engine/tools/update-product.tool.js";
import { organizationService, previewService, productService } from "../../services/index.js";
import { confirmationOf } from "./confirmation.js";
import { CHANGED_MEANWHILE, currentSetup, describeSetup, setupHead } from "./setup-answer.js";
import { type McpCaller, type SetupCall, setupHandler } from "./setup-call.js";
import { isOpenForSetup, setupStageOf } from "./setup-stage.js";

const WEBSITE_OR_DESCRIPTION =
  "Give the company's website, or a description of the company when it has none.";

const ALREADY_DESCRIBED =
  "Nothing was changed: this company already has a profile. Correct it with update_product.";

const NOT_REPLACED =
  "No website was found at this address, so nothing was replaced. Check the address with the founder, or correct the profile with update_product.";

const WEBSITE_FIXED =
  "Nothing was changed: the website stays as it is once Huglead looked for leads. The rest can change, with update_product.";

const TOO_MANY_WEBSITES =
  "Nothing was started: Huglead has read as many websites for this founder as it can today. They can try again tomorrow, or describe the company now, with set_product and only a description.";

const NOT_ALONE =
  "This account has just joined an organization, so nothing was started. Call get_started again.";

const STILL_WORKING = "Nothing was changed, because Huglead is still working on what it has.";

interface Reading {
  caller: McpCaller;
  confirmed: Product | null;
  organization: OrganizationWithViewerAccess;
  website: string;
}

interface ReadingQuestion {
  isDescribed: boolean;
  state: SetupCall;
  website: string;
}

async function ownOrganization({
  caller: { user },
  organization,
}: SetupCall): Promise<OrganizationWithViewerAccess> {
  if (organization !== null) {
    return organization;
  }

  const first = await organizationService.ensureForUser(user.id, user.name);
  const product = await repositories.product.findByOrganizationId(first.id);

  if (!isOpenForSetup(first, product)) {
    throw new ToolError("invalid_input", NOT_ALONE);
  }

  return first;
}

async function describeByHand(
  organizationId: string,
  website: string | null | undefined,
  description: string,
): Promise<ToolResult> {
  const product = await productService.startManually(organizationId, website);

  if (product.description !== null) {
    return describeSetup(await currentSetup(organizationId), ALREADY_DESCRIBED);
  }

  await productService.updateOfOrganization(
    organizationId,
    toProductChanges({ description }, product),
  );

  return describeSetup(await currentSetup(organizationId));
}

async function readWebsite({
  caller,
  confirmed,
  organization,
  website,
}: Reading): Promise<ToolResult> {
  const { id: organizationId } = organization;
  const outcome = await previewService.startAnalysis({
    ...caller,
    confirmed,
    organizationId,
    step: "profile",
    website,
  });

  if (outcome.status === "started") {
    return describeSetup({ organization, product: outcome.product });
  }

  switch (outcome.reason) {
    case "not_found":
    case "not_public":
      throw new ToolError("invalid_input", websiteRefusals[outcome.reason]);
    case "limit_reached":
      return describeSetup(await currentSetup(organizationId), TOO_MANY_WEBSITES);
    case "not_allowed":
    case "not_ready":
      return describeSetup(await currentSetup(organizationId), CHANGED_MEANWHILE);
  }
}

function readingConfirmation(
  { caller, organization, product }: SetupCall,
  website: string,
): string {
  return confirmationOf("product", {
    user_id: caller.user.id,
    organization_id: organization?.id ?? null,
    website,
    replaced: product === null ? null : { website: product.url, ...companyOf(product) },
  });
}

function askToRead({ isDescribed, state, website }: ReadingQuestion): ToolResult {
  const { product } = state;
  const replaces = product === null || product.description === null ? null : product.name;

  return {
    ...setupHead(state),
    status: "website_to_confirm",
    website,
    replaces,
    confirmation: readingConfirmation(state, website),
    next_step: [
      `Huglead would read ${website} and write the company profile from it. When the founder has just given you this address for Huglead, that is their yes. Otherwise ask them first.`,
      ...(replaces === null
        ? []
        : [
            "The company already has a profile, which this replaces, so ask the founder in any case.",
          ]),
      "After their yes, call set_product again with the same website and the confirmation.",
      ...(isDescribed
        ? [
            "The description was not stored, because Huglead writes one from the website. Correct it afterwards with update_product.",
          ]
        : []),
    ].join(" "),
  };
}

function isAt(product: Product, url: URL): boolean {
  return isAtWebsite(product, organizationWebsite(product.organizationId, url));
}

export const setUpProduct = setupHandler(
  setProductInput,
  async (call, { confirmation, description, website }) => {
    const { caller, product } = call;
    const stage = setupStageOf(product);

    if (stage === "working") {
      return describeSetup(call, STILL_WORKING);
    }

    if (stage === "preview") {
      return describeSetup(call, WEBSITE_FIXED);
    }

    const isStarted = product !== null && product.onboardingStep !== null;
    const hasProfile = isStarted && product.description !== null;

    if (website === undefined) {
      if (description === undefined) {
        throw new ToolError("invalid_input", WEBSITE_OR_DESCRIPTION);
      }

      if (hasProfile) {
        return describeSetup(call, ALREADY_DESCRIBED);
      }

      const { id } = await ownOrganization(call);
      return describeByHand(id, isStarted ? undefined : null, description);
    }

    const checked = await publicWebsite(website, false);

    if (!checked.ok) {
      if (checked.refusal === "not_public" || description === undefined) {
        throw new ToolError("invalid_input", websiteRefusals[checked.refusal]);
      }

      if (hasProfile) {
        return describeSetup(call, NOT_REPLACED);
      }

      const { id } = await ownOrganization(call);
      return describeByHand(id, website, description);
    }

    if (hasProfile && isAt(product, checked.url)) {
      return describeSetup(call, ALREADY_DESCRIBED);
    }

    const { url } = organizationWebsite("", checked.url);

    if (confirmation !== readingConfirmation(call, url)) {
      return askToRead({ isDescribed: description !== undefined, state: call, website: url });
    }

    return readWebsite({
      caller,
      confirmed: product,
      organization: await ownOrganization(call),
      website,
    });
  },
);

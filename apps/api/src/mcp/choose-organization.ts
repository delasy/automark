import { type OrganizationWithViewerAccess, type Product, repositories } from "@huglead/db";
import * as z from "zod";
import { type Tool, ToolError, type ToolResult } from "../engine/tools/define-tool.js";
import { organizationPlanService } from "../services/index.js";
import { isOrganizationOwner, resolveViewerRole } from "../services/organization.service.js";

export type OrganizationChoice =
  { organization: OrganizationWithViewerAccess } | { question: ToolResult };

type ChoiceStatus = "choose_organization" | "unknown_organization";

const NamedOrganizationSchema = z.object({ organization: z.string().optional() });
const NamedProductSchema = z.object({ product_id: z.string() });
const NamedLeadSchema = z.object({ lead_id: z.string() });
const NamedLeadsSchema = z.object({ outcomes: z.array(NamedLeadSchema).min(1) });

const ASK_THE_FOUNDER = "Ask the founder when it is not clear which one that is.";
const ANOTHER_ACCOUNT =
  "If the founder expects another one, they signed in here with a different Huglead account than on the website.";
const NOBODY_THERE =
  "When nobody is there to ask, make this call for each organization whose plan is active.";

function hasPlan(organization: OrganizationWithViewerAccess): boolean {
  return organizationPlanService.resolveAccessState(organization) === "normal";
}

function isOwn(organization: OrganizationWithViewerAccess): boolean {
  return isOrganizationOwner(resolveViewerRole(organization));
}

function namedOrganization(input: unknown): string | undefined {
  const parsed = NamedOrganizationSchema.safeParse(input);

  if (!parsed.success) {
    throw new ToolError("invalid_input", z.prettifyError(parsed.error));
  }

  return parsed.data.organization?.trim().toLowerCase();
}

export function askForAnotherAccount(input: unknown): ToolResult | null {
  return namedOrganization(input) === undefined
    ? null
    : {
        status: "unknown_organization",
        organizations: [],
        next_step: `This account has no organization yet. ${ANOTHER_ACCOUNT} Otherwise make the call again without \`organization\`.`,
      };
}

async function ownersOfNamedRecords(input: unknown): Promise<string[] | null> {
  const product = NamedProductSchema.safeParse(input);

  if (product.success) {
    const found = await repositories.product.findById(product.data.product_id);
    return found === null ? [] : [found.organizationId];
  }

  const lead = NamedLeadSchema.safeParse(input);
  const leads = NamedLeadsSchema.safeParse(input);
  const named = lead.success ? [lead.data] : (leads.data?.outcomes ?? []);

  return named.length === 0
    ? null
    : repositories.lead.listOrganizationIds(named.map(({ lead_id: leadId }) => leadId));
}

function describeOrganization(
  organization: OrganizationWithViewerAccess,
  products: readonly Product[],
) {
  const product = products.find(({ organizationId }) => organizationId === organization.id);

  return {
    organization: organization.slug,
    name: organization.name,
    plan: hasPlan(organization) ? "active" : "none",
    product:
      product === undefined
        ? null
        : { product_id: product.id, name: product.name, website: product.url },
  };
}

async function askWhich(
  status: ChoiceStatus,
  { hints, name }: Tool,
  organizations: readonly OrganizationWithViewerAccess[],
): Promise<OrganizationChoice> {
  const products = await repositories.product.listByOrganizationIds(
    organizations.map(({ id }) => id),
  );
  const callAgain = `Call ${name} again with \`organization\` set to the one the founder means, and name it in every call after that. ${ASK_THE_FOUNDER}`;

  return {
    question: {
      status,
      organizations: organizations.map((organization) =>
        describeOrganization(organization, products),
      ),
      next_step:
        status === "unknown_organization"
          ? `This account has no organization with that slug, only those listed. ${ANOTHER_ACCOUNT} ${callAgain}`
          : `This account has several organizations, one for each product. ${callAgain}${hints.readOnly ? ` ${NOBODY_THERE}` : ""}`,
    },
  };
}

export async function chooseOrganization(
  tool: Tool,
  organizations: readonly [OrganizationWithViewerAccess, ...OrganizationWithViewerAccess[]],
  input: unknown,
): Promise<OrganizationChoice> {
  const slug = namedOrganization(input);

  if (slug !== undefined) {
    const named = organizations.find((organization) => organization.slug === slug);

    if (named === undefined) {
      return askWhich("unknown_organization", tool, organizations);
    }

    if (tool.sameForEveryOrganization !== true) {
      return { organization: named };
    }
  }

  const [first, ...others] = organizations;

  if (others.length === 0) {
    return { organization: first };
  }

  if (tool.sameForEveryOrganization === true) {
    return {
      organization: organizations.find(hasPlan) ?? organizations.find(isOwn) ?? first,
    };
  }

  const parsed = tool.input.safeParse(input);

  if (!parsed.success) {
    throw new ToolError("invalid_input", z.prettifyError(parsed.error));
  }

  const ownerIds = await ownersOfNamedRecords(parsed.data);

  if (ownerIds === null) {
    return askWhich("choose_organization", tool, organizations);
  }

  const [owner, ...moreOwners] = organizations.filter(({ id }) => ownerIds.includes(id));

  if (owner === undefined) {
    throw new ToolError("not_found", "No organization of this account has a record with this id.");
  }

  if (moreOwners.length > 0) {
    const slugs = [owner, ...moreOwners].map((organization) => organization.slug).join(", ");

    throw new ToolError(
      "invalid_input",
      `These leads belong to different organizations (${slugs}), so nothing was done. Make one call for each, with only its own leads.`,
    );
  }

  return { organization: owner };
}

import type { ToolName } from "./tool-workspace.js";

const ORGANIZATION_PATH = "/api/organizations/{organizationId}";

export type Role = "admin" | "member" | "owner";

export const leastWebRoles: Readonly<Record<string, Role>> = {
  [`DELETE ${ORGANIZATION_PATH}`]: "owner",
  [`DELETE ${ORGANIZATION_PATH}/invites/{inviteId}`]: "admin",
  [`DELETE ${ORGANIZATION_PATH}/leads/{leadId}/rejection`]: "member",
  [`DELETE ${ORGANIZATION_PATH}/leads/{leadId}/sent`]: "member",
  [`DELETE ${ORGANIZATION_PATH}/logo`]: "admin",
  [`DELETE ${ORGANIZATION_PATH}/members/{userId}`]: "admin",
  [`DELETE ${ORGANIZATION_PATH}/subscription`]: "owner",
  [`DELETE ${ORGANIZATION_PATH}/subscription/pending`]: "owner",
  [`GET ${ORGANIZATION_PATH}/billing`]: "admin",
  [`GET ${ORGANIZATION_PATH}/companies`]: "admin",
  [`GET ${ORGANIZATION_PATH}/companies/x-account`]: "admin",
  [`GET ${ORGANIZATION_PATH}/leads`]: "member",
  [`GET ${ORGANIZATION_PATH}/leads/count`]: "member",
  [`GET ${ORGANIZATION_PATH}/leads/{leadId}`]: "member",
  [`GET ${ORGANIZATION_PATH}/members`]: "member",
  [`GET ${ORGANIZATION_PATH}/messages`]: "member",
  [`GET ${ORGANIZATION_PATH}/preview`]: "owner",
  [`GET ${ORGANIZATION_PATH}/product`]: "member",
  [`GET ${ORGANIZATION_PATH}/product/keywords-without-room`]: "member",
  [`GET ${ORGANIZATION_PATH}/subscription`]: "admin",
  [`PATCH ${ORGANIZATION_PATH}`]: "admin",
  [`PATCH ${ORGANIZATION_PATH}/members/{userId}`]: "admin",
  [`PATCH ${ORGANIZATION_PATH}/product`]: "admin",
  [`POST ${ORGANIZATION_PATH}/invites`]: "admin",
  [`POST ${ORGANIZATION_PATH}/invites/{inviteId}/resend`]: "admin",
  [`POST ${ORGANIZATION_PATH}/leave`]: "member",
  [`POST ${ORGANIZATION_PATH}/logo`]: "admin",
  [`POST ${ORGANIZATION_PATH}/logo/presign`]: "admin",
  [`POST ${ORGANIZATION_PATH}/messages/preview`]: "admin",
  [`POST ${ORGANIZATION_PATH}/preview`]: "owner",
  [`POST ${ORGANIZATION_PATH}/product/analysis`]: "owner",
  [`POST ${ORGANIZATION_PATH}/product/customer`]: "owner",
  [`POST ${ORGANIZATION_PATH}/product/keyword-suggestions`]: "admin",
  [`POST ${ORGANIZATION_PATH}/product/manual`]: "owner",
  [`POST ${ORGANIZATION_PATH}/product/profile-draft`]: "admin",
  [`POST ${ORGANIZATION_PATH}/product/setup-retry`]: "admin",
  [`POST ${ORGANIZATION_PATH}/product/targeting-draft`]: "admin",
  [`POST ${ORGANIZATION_PATH}/seen`]: "member",
  [`POST ${ORGANIZATION_PATH}/subscription/checkout`]: "owner",
  [`POST ${ORGANIZATION_PATH}/subscription/payment-method`]: "owner",
  [`PUT ${ORGANIZATION_PATH}/billing/address`]: "admin",
  [`PUT ${ORGANIZATION_PATH}/leads/{leadId}/rejection`]: "member",
  [`PUT ${ORGANIZATION_PATH}/leads/{leadId}/sent`]: "member",
  [`PUT ${ORGANIZATION_PATH}/messages`]: "admin",
  [`PUT ${ORGANIZATION_PATH}/onboarding-step`]: "owner",
};

const PRODUCT = `${ORGANIZATION_PATH}/product`;
const LEADS = `${ORGANIZATION_PATH}/leads`;

export const webCounterparts = {
  get_started: [`GET ${PRODUCT}`, `GET ${LEADS}/count`],
  manage_billing: [`GET ${ORGANIZATION_PATH}/billing`, `GET ${ORGANIZATION_PATH}/subscription`],
  set_product: [`PATCH ${PRODUCT}`],
  get_product: [`GET ${PRODUCT}`],
  update_product: [`PATCH ${PRODUCT}`],
  confirm_setup: [],
  update_tracking: [`PATCH ${PRODUCT}`],
  list_leads: [`GET ${LEADS}`],
  get_lead: [`GET ${LEADS}/{leadId}`],
  get_templates: [`GET ${ORGANIZATION_PATH}/messages`],
  update_template: [`PUT ${ORGANIZATION_PATH}/messages`],
  record_outcomes: [`PUT ${LEADS}/{leadId}/sent`, `PUT ${LEADS}/{leadId}/rejection`],
  get_report: [`GET ${LEADS}`],
  get_playbook: [],
} as const satisfies Record<ToolName, readonly string[]>;

const roles: readonly Role[] = ["member", "admin", "owner"];

function leastWebRoleOf(route: string): Role {
  const role = leastWebRoles[route];

  if (role === undefined) {
    throw new Error(`The website has no route ${route}`);
  }

  return role;
}

export function mayDoOnTheWeb(tool: string, role: Role): boolean {
  const counterparts = new Map<string, readonly string[]>(Object.entries(webCounterparts));

  return (counterparts.get(tool) ?? []).every(
    (route) => roles.indexOf(role) >= roles.indexOf(leastWebRoleOf(route)),
  );
}

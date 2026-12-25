import {
  type OrganizationAccessProjection,
  type OrganizationRole,
  type Product,
  repositories,
} from "@huglead/db";
import { hasUsableKey, reportMissingKey } from "../engine/missing-key.js";
import { previewConstants } from "../engine/preview/constants.js";
import { countForToday, type DailyCount, giveBackHits } from "../engine/preview/daily-counts.js";
import {
  BudgetRefusedError,
  inUnpaidRun,
  reportBudgetRefusal,
  type UnpaidRun,
} from "../engine/preview/unpaid-run.js";
import type { VendorSecret } from "../engine/sources/registry.js";
import { VendorError } from "../engine/vendor-error.js";
import { runInBackground } from "../lib/background.js";
import { reportError } from "../lib/error-reporting.js";
import { organizationPlanService } from "./organization-plan.service.js";
import { isOrganizationAdmin, isOrganizationOwner } from "./organization.service.js";

export interface SetupRequest {
  access: OrganizationAccessProjection | null;
  ipAddress: string;
  organizationId: string;
  user: { email: string; id: string };
  viewerRole: OrganizationRole;
}

export interface Setup {
  product: Product;
  run: UnpaidRun | null;
}

interface VendorQuestion<Answer> {
  ask: () => Promise<Answer>;
  name: DailyCount;
  secrets: readonly VendorSecret[];
}

export interface SetupRefusal<Reason extends string> {
  reason: Reason;
  status: "refused";
}

type VendorOutcome<Answer> =
  { answer: Answer; status: "answered" } | SetupRefusal<"limit_reached" | "unavailable">;

export async function findSetup({
  access,
  organizationId,
  viewerRole,
}: SetupRequest): Promise<Setup | null> {
  const product = await repositories.product.findByOrganizationId(organizationId);

  if (product === null || access === null) {
    return null;
  }

  if (access.subscription === null) {
    const { countedSince: since, unansweredSetupMs } = previewConstants;
    const unansweredSince = new Date(Date.now() - unansweredSetupMs);

    return isOrganizationOwner(viewerRole) && product.onboardingStep !== null
      ? { product, run: { kind: "setup", productId: product.id, since, unansweredSince } }
      : null;
  }

  const isPaying = organizationPlanService.resolveAccessState(access) === "normal";
  return isPaying && isOrganizationAdmin(viewerRole) ? { product, run: null } : null;
}

export async function askVendor<Answer>(
  request: SetupRequest,
  { product: { id: productId }, run }: Setup,
  { ask, name, secrets }: VendorQuestion<Answer>,
): Promise<VendorOutcome<Answer>> {
  const missing = secrets.find((secret) => !hasUsableKey(secret));

  if (missing !== undefined) {
    runInBackground(reportMissingKey(missing), { phase: "engine_missing_key", productId });
    return { reason: "unavailable", status: "refused" };
  }

  const hits = await countForToday(name, request);

  if (hits === null) {
    return { reason: "limit_reached", status: "refused" };
  }

  try {
    return { answer: await (run === null ? ask() : inUnpaidRun(run, ask)), status: "answered" };
  } catch (err) {
    if (err instanceof BudgetRefusedError) {
      await giveBackHits(hits);
      runInBackground(reportBudgetRefusal(err), { phase: "engine_unpaid_limit", productId });
      return { reason: "limit_reached", status: "refused" };
    }

    if (err instanceof VendorError) {
      reportError(err, { extra: { name, phase: "setup_request", productId } });
      return { reason: "unavailable", status: "refused" };
    }

    throw err;
  }
}

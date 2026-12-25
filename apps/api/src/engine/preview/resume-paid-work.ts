import { isOnboarding, LeadStatus, type Product, repositories } from "@huglead/db";
import { claimPlaces, releasePlaces } from "../../lib/claim-places.js";
import { enqueue, enqueueAll } from "../enqueue.js";
import { isBuildStalled } from "../profile/build-stalled.js";
import { profileConstants } from "../profile/constants.js";
import { ownSearches } from "../profile/own-searches.js";
import { reportFailure } from "../report-failure.js";
import { sendMissedChanges } from "../targeting/missed-changes.js";
import { previewConstants } from "./constants.js";

export async function enqueueWaitingLeads(productId: string): Promise<void> {
  const { new: waiting } = LeadStatus;
  const leadIds = await repositories.lead.listIdsByStatus(productId, [waiting]);
  await repositories.lead.moveStatus(leadIds, { from: waiting, to: waiting });
  await enqueueAll(leadIds.map((leadId) => ({ type: "lead.enrich", leadId })));
}

export async function enqueuePreviewLeads(productId: string): Promise<void> {
  const leads = await repositories.lead.listFirstFound({
    limit: previewConstants.leadGoal,
    productId,
  });

  await enqueueAll(
    leads
      .filter(({ personId, status }) => status === LeadStatus.new && personId === null)
      .map(({ id: leadId }) => ({ type: "lead.enrich", leadId })),
  );
}

function owesBuild(product: Product): boolean {
  const { description, status } = product;
  const wasDescribed = status === "needs_description" && description !== null;

  return isOnboarding(product) || status === "building" || wasDescribed;
}

async function startFullBuild(product: Product): Promise<void> {
  const { offer, onboardingStep, status } = product;
  const canBuild =
    status === "ready" ||
    (status === "needs_description" && offer !== "") ||
    isBuildStalled(product) ||
    !isOnboarding(product);
  const building = canBuild
    ? await repositories.product.updateIfUnchanged(product, {
        status: "building",
        onboardingStep: onboardingStep ?? "payment",
      })
    : null;

  if (building === null) {
    return;
  }

  try {
    await enqueue({ type: "profile.build", productId: product.id });
  } catch (err) {
    await repositories.product.updateIfUnchanged(building, { status });
    throw err;
  }
}

async function continueWithLeads(product: Product): Promise<void> {
  try {
    await enqueueWaitingLeads(product.id);

    if (product.trackedEvents !== null) {
      await enqueue({ type: "events.plan", productId: product.id });
    }

    if (ownSearches(product).length > 0) {
      await enqueue({ type: "accounts.sync", productId: product.id });
    }

    await sendMissedChanges(product, new Date());
  } catch (err) {
    await repositories.product.updateIfUnchanged(product, { onboardingStep: "payment" });
    throw err;
  }
}

export async function resumePaidWork(organizationId: string): Promise<void> {
  const product = await repositories.product.findByOrganizationId(organizationId);

  if (product !== null) {
    await (owesBuild(product) ? startFullBuild(product) : continueWithLeads(product));
  }
}

async function restartBuild(product: Product): Promise<void> {
  const { paidBuildRestarts } = previewConstants;
  const places = await claimPlaces(
    [{ ...paidBuildRestarts, key: `engine:paid-build:${product.id}` }],
    { id: product.id },
  );

  if (places === null) {
    return;
  }

  try {
    await startFullBuild(product);
  } catch (err) {
    await releasePlaces(places);
    throw err;
  }
}

export async function finishPaidOnboardings(now: Date = new Date()): Promise<void> {
  const products = await repositories.product.listPaidInOnboarding({
    limit: previewConstants.paidOnboardingsPerTick,
    untouchedSince: new Date(now.getTime() - profileConstants.buildStalledAfterMs),
  });

  await Promise.all(
    products.map((product) =>
      reportFailure("engine_paid_onboarding", () => restartBuild(product), {
        productId: product.id,
      }),
    ),
  );
}

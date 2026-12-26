import { isOnboarding, LeadStatus, type Product, repositories } from "@huglead/db";
import type { SetupRetryDto } from "@huglead/shared/dtos";
import { claimPlaces, type PlaceLimit, releasePlaces } from "../../lib/claim-places.js";
import { enqueue, enqueueAll } from "../enqueue.js";
import { profileConstants } from "../profile/constants.js";
import { ownSearches } from "../profile/own-searches.js";
import { reportFailure } from "../report-failure.js";
import { sendMissedChanges } from "../targeting/missed-changes.js";
import { previewConstants } from "./constants.js";
import {
  hasTryEnded,
  mayRestartFreely,
  recordSetupFailure,
  recordStalledSetup,
} from "./setup-failure.js";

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

async function canBuild(product: Product): Promise<boolean> {
  const { offer, status } = product;

  return (
    status === "ready" ||
    (status === "needs_description" && offer !== "") ||
    !isOnboarding(product) ||
    (status === "building" && (await hasTryEnded(product)))
  );
}

async function startFullBuild(
  product: Product,
  onboardingStep = product.onboardingStep,
): Promise<boolean> {
  if (!(await canBuild(product))) {
    return false;
  }

  await recordStalledSetup(product);

  const { id: productId, status } = product;
  const building = await repositories.product.updateIfUnchanged(product, {
    status: "building",
    onboardingStep,
  });

  if (building === null) {
    return false;
  }

  try {
    await enqueue({
      type: "profile.build",
      productId,
      startedAt: building.updatedAt.toISOString(),
    });
  } catch (err) {
    const stopped = await repositories.product.updateIfUnchanged(building, { status });

    if (stopped?.status === "building") {
      await recordSetupFailure(stopped, "free");
    }

    throw err;
  }

  return true;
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

  if (product === null) {
    return;
  }

  if (owesBuild(product)) {
    await startFullBuild(product, product.onboardingStep ?? "payment");
  } else {
    await continueWithLeads(product);
  }
}

async function startInPlace(product: Product, limit: PlaceLimit): Promise<SetupRetryDto["status"]> {
  const places = await claimPlaces([limit], { id: product.id });

  if (places === null) {
    return "limit_reached";
  }

  try {
    if (await startFullBuild(product)) {
      return "started";
    }
  } catch (err) {
    await releasePlaces(places);
    throw err;
  }

  await releasePlaces(places);
  return "running";
}

export async function retrySetup(product: Product): Promise<SetupRetryDto["status"]> {
  if (product.status !== "building") {
    return "finished";
  }

  return (await hasTryEnded(product))
    ? startInPlace(product, {
        ...previewConstants.setupRetries,
        key: `engine:setup-retry:${product.id}`,
      })
    : "running";
}

async function restartBuild(product: Product): Promise<void> {
  if (await mayRestartFreely(product)) {
    await startFullBuild(product);
    return;
  }

  await startInPlace(product, {
    ...previewConstants.paidBuildRestarts,
    key: `engine:build-restart:${product.id}`,
  });
}

export async function finishPaidOnboardings(now: Date = new Date()): Promise<void> {
  const products = await repositories.product.listPaidUnfinished({
    limit: previewConstants.paidOnboardingsPerTick,
    untouchedSince: new Date(now.getTime() - profileConstants.buildStalledAfterMs),
  });

  await Promise.all(
    products.map((product) =>
      reportFailure("engine_paid_onboarding", async () => restartBuild(product), {
        productId: product.id,
      }),
    ),
  );
}

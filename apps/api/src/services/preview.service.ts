import { isSetUp, type Product, type ProductUpdate, repositories } from "@huglead/db";
import { limits, type OnboardingStep } from "@huglead/shared/constants";
import { enqueue } from "../engine/enqueue.js";
import type { EngineMessage } from "../engine/messages.js";
import {
  budgetDayStart,
  isPreviewSearching,
  previewConstants,
  previewStartOf,
} from "../engine/preview/constants.js";
import {
  networkKey,
  type PersonKeys,
  personKeys,
  websiteKey,
} from "../engine/preview/limit-keys.js";
import { isBuildStalled } from "../engine/profile/build-stalled.js";
import { hasCustomer } from "../engine/profile/has-customer.js";
import { withFoundAccounts } from "../engine/profile/own-accounts.js";
import { publicWebsite, type WebsiteRefusal } from "../engine/profile/public-website.js";
import { organizationWebsite } from "../engine/profile/website.js";
import { reportFailure } from "../engine/report-failure.js";
import {
  type ClaimedPlaces,
  claimPlaces,
  type PlaceLimit,
  releasePlaces,
  tookPlaceAfter,
} from "../lib/claim-places.js";
import { isOrganizationOwner } from "./organization.service.js";

export interface OnboardingStarter {
  ipAddress: string;
  user: { email: string; emailVerified: boolean; id: string };
}

export interface PreviewStart extends OnboardingStarter {
  confirmed?: Pick<Product, "updatedAt"> | null;
  organizationId: string;
}

export interface AnalysisStart extends PreviewStart {
  description?: string;
  step: OnboardingStep;
  website: string;
}

type StartRefusal = "limit_reached" | "not_allowed" | "not_ready";

export type StartOutcome<Started> =
  (Started & { status: "started" }) | { reason: StartRefusal; status: "refused" };

export type CustomerOutcome = StartOutcome<{ product: Product }>;

export type AnalysisOutcome = CustomerOutcome | { reason: WebsiteRefusal; status: "refused" };

export type PreviewOutcome = StartOutcome<{ previewEndsAt: Date }>;

type PlaceName = keyof typeof previewConstants.places;

type StartedJob = "analysis" | "customer" | "preview";

function unwrittenProfile({ ownAccounts, tone, voice }: Product): ProductUpdate {
  return {
    offer: "",
    icp: "",
    voice: tone === null ? "" : voice,
    industry: null,
    painPoints: [],
    keyFeatures: [],
    socialProof: [],
    ownAccounts: withFoundAccounts(ownAccounts, { companyLinkedinUrl: null, companyXHandle: null }),
    targetTitles: [],
    targetIndustries: [],
    targetLocations: [],
    targetCompanyTypes: [],
    targetCompanySizes: [],
    keywords: [],
    keywordSuggestions: [],
    exclusions: [],
    competitors: [],
  };
}

function refused(reason: StartRefusal) {
  return { reason, status: "refused" } as const;
}

function placeLimit(name: PlaceName, key: string): PlaceLimit {
  return { ...previewConstants.places[name], key: `onboarding:${name}:${key}` };
}

function personLimits(name: PlaceName, { email, user }: PersonKeys): PlaceLimit[] {
  return [placeLimit(name, user), placeLimit(name, email)];
}

async function mayStart({ organizationId, user }: PreviewStart): Promise<boolean> {
  const membership = await repositories.organization.findMembershipAccess(organizationId, user.id);
  const role = membership?.organization.members[0]?.role;

  return (
    user.emailVerified &&
    membership !== null &&
    membership.access.subscription === null &&
    role !== undefined &&
    isOrganizationOwner(role)
  );
}

function openPreviewOf(product: Product | null): PreviewOutcome | null {
  const previewEndsAt = product?.previewEndsAt ?? null;
  return previewEndsAt !== null && previewEndsAt > new Date()
    ? { previewEndsAt, status: "started" }
    : null;
}

async function openedMeanwhile(
  organizationId: string,
  userLimit: PlaceLimit,
): Promise<PreviewOutcome | null> {
  const open = openPreviewOf(await repositories.product.findByOrganizationId(organizationId));

  if (open !== null) {
    return open;
  }

  const openSince = previewStartOf(new Date());
  const organization = await repositories.organization.findById(organizationId);
  const isOpening =
    (organization?.previewUsedAt ?? openSince) > openSince ||
    (await tookPlaceAfter(userLimit, organizationId, openSince));

  return isOpening ? refused("not_ready") : null;
}

async function canPayForStart({ id: productId }: Product): Promise<boolean> {
  const { countedSince: since, leastStartMicros, runCapMicros } = previewConstants;
  const { reservedMicros, settledMicros } = await repositories.providerUsage.costOfUnpaidRun({
    kind: "preview",
    productId,
    since,
  });

  return reservedMicros + settledMicros + leastStartMicros <= runCapMicros;
}

function changedSince(confirmed: PreviewStart["confirmed"], product: Product | null): boolean {
  return confirmed !== undefined && confirmed?.updatedAt.getTime() !== product?.updatedAt.getTime();
}

function isBuilding(product: Product): boolean {
  return product.status === "building" && !isBuildStalled(product);
}

function messageOf(job: StartedJob, { id: productId, updatedAt }: Product): EngineMessage {
  const startedAt = updatedAt.toISOString();

  switch (job) {
    case "analysis":
      return { type: "profile.build", productId, startedAt };
    case "customer":
      return { type: "customer.write", productId, startedAt };
    case "preview":
      return { type: "profile.build", productId };
  }
}

async function startJob(
  product: Product,
  job: StartedJob,
  changes: ProductUpdate = {},
): Promise<Product | null> {
  const building = await repositories.product.updateIfUnchanged(product, {
    ...changes,
    status: "building",
  });

  if (building !== null) {
    try {
      await enqueue(messageOf(job, building));
    } catch (err) {
      await repositories.product.updateIfUnchanged(building, {
        onboardingStep: product.onboardingStep,
        previewEndsAt: product.previewEndsAt,
        status: job === "analysis" ? "needs_description" : "ready",
      });
      throw err;
    }
  }

  return building;
}

export class PreviewService {
  public async startAnalysis(input: AnalysisStart): Promise<AnalysisOutcome> {
    const { confirmed, description, ipAddress, organizationId, step, website } = input;

    if (!(await mayStart(input))) {
      return refused("not_allowed");
    }

    const checked = await publicWebsite(website, description !== undefined);

    if (!checked.ok) {
      return { reason: checked.refusal, status: "refused" };
    }

    const places = await claimPlaces(
      [
        ...personLimits("analysesPerPerson", personKeys(input.user)),
        placeLimit("analysesPerIpAddress", networkKey(ipAddress)),
      ],
      { id: organizationId },
    );

    if (places === null) {
      return refused("limit_reached");
    }

    return this.startOrRelease(places, async () => {
      const { name, productId: id, url } = organizationWebsite(organizationId, checked.url);
      const isCreated = await repositories.product.createIfOrganizationHasNone({
        id,
        organizationId,
        url,
        name,
        description,
      });
      const product = await repositories.product.findByOrganizationId(organizationId);

      const isBusy = !isCreated && product !== null && isBuilding(product);
      const isOutdated = isCreated ? confirmed != null : changedSince(confirmed, product);

      if (product === null || isBusy || isOutdated || openPreviewOf(product) !== null) {
        return refused("not_ready");
      }

      const isFinished = isSetUp(product);
      const isOtherCompany = product.previewEndsAt !== null && product.url !== url;

      if (isFinished || isOtherCompany) {
        return refused("not_allowed");
      }

      const building = await startJob(product, "analysis", {
        ...unwrittenProfile(product),
        name,
        url,
        description: description ?? null,
        onboardingStep: step,
      });

      return building === null ? refused("not_ready") : { product: building, status: "started" };
    });
  }

  public async startCustomer(input: PreviewStart): Promise<CustomerOutcome> {
    const { confirmed, ipAddress, organizationId } = input;

    if (!(await mayStart(input))) {
      return refused("not_allowed");
    }

    const product = await repositories.product.findByOrganizationId(organizationId);

    if (product === null || product.onboardingStep === null || product.description === null) {
      return refused("not_allowed");
    }

    const isBusy = isBuilding(product) || isPreviewSearching(product.previewEndsAt, new Date());

    if (isBusy || changedSince(confirmed, product)) {
      return refused("not_ready");
    }

    if (hasCustomer(product)) {
      return { product, status: "started" };
    }

    const places = await claimPlaces(
      [
        ...personLimits("customersPerPerson", personKeys(input.user)),
        placeLimit("customersPerIpAddress", networkKey(ipAddress)),
      ],
      { id: organizationId },
    );

    if (places === null) {
      return refused("limit_reached");
    }

    return this.startOrRelease(places, async () => {
      const building = await startJob(product, "customer", { onboardingStep: "customer" });
      return building === null ? refused("not_ready") : { product: building, status: "started" };
    });
  }

  public async startPreview(input: PreviewStart): Promise<PreviewOutcome> {
    const { confirmed, ipAddress, organizationId, user } = input;

    if (!(await mayStart(input))) {
      return refused("not_allowed");
    }

    const product = await repositories.product.findByOrganizationId(organizationId);
    const open = openPreviewOf(product);

    if (open !== null) {
      return open;
    }

    const isDescribed = product !== null && (product.offer !== "" || product.description !== null);

    if (!isDescribed || isBuilding(product) || changedSince(confirmed, product)) {
      return refused("not_ready");
    }

    if (!(await canPayForStart(product))) {
      return refused("limit_reached");
    }

    const keys = personKeys(user);
    const isPayingOwner = await repositories.organization.ownsPaying(user.id);
    const ofPerson = isPayingOwner ? "previewsPerPayingOwner" : "previewsPerPerson";
    const website = product.url === null ? null : websiteKey(product.url);
    const places = await claimPlaces(
      [
        ...personLimits(ofPerson, keys),
        ...(website === null ? [] : [placeLimit("previewsPerWebsite", website)]),
        placeLimit("previewsPerIpAddress", networkKey(ipAddress)),
      ],
      { id: organizationId, reuseAfterMs: previewConstants.windowMs },
    );

    const outcome =
      places === null
        ? refused("limit_reached")
        : await this.startOrRelease(places, () => this.openPreview(product, user.id));

    if (outcome.status !== "started") {
      return (await openedMeanwhile(organizationId, placeLimit(ofPerson, keys.user))) ?? outcome;
    }

    if (isPayingOwner) {
      await reportFailure("preview_free_place", async () => {
        await Promise.all(
          personLimits("previewsPerPerson", keys).map((limit) =>
            claimPlaces([limit], { id: organizationId }),
          ),
        );
      });
    }

    return outcome;
  }

  private async openPreview(product: Product, userId: string): Promise<PreviewOutcome> {
    const { organizationId } = product;
    const now = new Date();
    const previewEndsAt = new Date(now.getTime() + previewConstants.windowMs);
    const isUsed = await repositories.organization.usePreview({
      budget: {
        capMicros: previewConstants.dayBudgetMicros,
        previewMicros: previewConstants.runCapMicros,
        since: budgetDayStart(now),
      },
      maxUnpaid: limits.MAX_UNPAID_ORGANIZATIONS_PER_USER,
      now,
      openSince: previewStartOf(now),
      organizationId,
      userId,
    });

    if (!isUsed) {
      return refused("limit_reached");
    }

    const onboardingStep = product.onboardingStep === null ? null : "leads";

    try {
      if ((await startJob(product, "preview", { onboardingStep, previewEndsAt })) !== null) {
        return { previewEndsAt, status: "started" };
      }
    } catch (err) {
      await repositories.organization.giveBackPreview(organizationId, now);
      throw err;
    }

    await repositories.organization.giveBackPreview(organizationId, now);
    return refused("not_ready");
  }

  private async startOrRelease<Outcome extends { status: string }>(
    places: ClaimedPlaces,
    start: () => Promise<Outcome>,
  ): Promise<Outcome> {
    let outcome: Outcome;

    try {
      outcome = await start();
    } catch (err) {
      await releasePlaces(places);
      throw err;
    }

    if (outcome.status !== "started") {
      await releasePlaces(places);
    }

    return outcome;
  }
}

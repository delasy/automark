import { isOnboarding, isSetUp, type Product, type ProductUpdate, repositories } from "@huglead/db";
import { errors, httpStatus, type OnboardingStep, toneVoices } from "@huglead/shared/constants";
import { isPlanningPreview } from "@huglead/shared/dtos";
import type { SaveOnboardingStepBody, UpdateProductBody } from "@huglead/shared/validators";
import { HTTPException } from "hono/http-exception";
import { randomUUID } from "node:crypto";
import { enqueue } from "../engine/enqueue.js";
import { isBuildStalled, needsDescription } from "../engine/profile/build-stalled.js";
import { savedAccounts } from "../engine/profile/own-accounts.js";
import { startBuild } from "../engine/profile/start-build.js";
import {
  isNamedAfterHost,
  organizationWebsite,
  type OrganizationWebsite,
} from "../engine/profile/website.js";
import { sendTargetingChange } from "../engine/targeting/send-change.js";
import { requirePublicWebsite } from "./require-public-website.js";

const UPDATE_TRIES = 10;
const MANUAL_STEP: OnboardingStep = "profile";

interface UpdateMode {
  isSettingUp: boolean;
  startsBuild: boolean;
}

export interface ProductServiceDeps {
  nameOrganizationAfter: (organizationId: string, companyName: string) => Promise<void>;
}

async function requireWebsite(
  organizationId: string,
  website: string,
  hasDescription: boolean,
): Promise<OrganizationWebsite> {
  return organizationWebsite(organizationId, await requirePublicWebsite(website, hasDescription));
}

async function hasNeverPaid({ id }: Product): Promise<boolean> {
  return (await repositories.engineAccess.ofProduct(id))?.hasNeverPaid === true;
}

async function requireChangeableWebsite(product: Product, newUrl: string | null): Promise<void> {
  if (product.url !== newUrl && (await hasNeverPaid(product))) {
    throw new HTTPException(httpStatus.PAYMENT_REQUIRED, {
      message: errors.ORGANIZATION_ACCESS_RESTRICTED,
    });
  }
}

function onboardingChanges(
  product: Product,
  { description = product.description }: UpdateProductBody,
  isSettingUp: boolean,
): ProductUpdate {
  const isDescribed = description !== null;
  const isRewritten = isSettingUp && description !== product.description;

  return {
    ...(isRewritten ? { offer: "", icp: "" } : {}),
    ...(isDescribed && product.status === "needs_description" ? { status: "ready" } : {}),
  };
}

function manualUrl(product: Product, site: OrganizationWebsite | null | undefined): string | null {
  return site === undefined ? product.url : (site?.url ?? null);
}

function manualChanges(
  product: Product,
  site: OrganizationWebsite | null | undefined,
): ProductUpdate {
  const url = manualUrl(product, site);
  const isKnown = product.offer !== "" || product.description !== null;
  const status = isKnown ? "ready" : "needs_description";

  return {
    ...(product.onboardingStep === null ? { onboardingStep: MANUAL_STEP } : {}),
    ...(product.status === "building" ? { status } : {}),
    ...(url === product.url
      ? {}
      : {
          url,
          offer: "",
          icp: "",
          ...(isNamedAfterHost(product) ? { name: site?.name ?? "" } : {}),
        }),
  };
}

async function owesBuild(product: Product, { description }: UpdateProductBody): Promise<boolean> {
  return (
    typeof description === "string" &&
    needsDescription(product) &&
    (await repositories.engineAccess.ofProduct(product.id))?.isPaying === true
  );
}

function buildChanges(product: Product): ProductUpdate {
  const isRewritten = product.status === "building" && !isOnboarding(product);
  return { status: "building", ...(isRewritten ? { offer: "", icp: "" } : {}) };
}

export class ProductService {
  public constructor(private readonly deps: ProductServiceDeps) {}

  public async saveOnboardingStep(
    organizationId: string,
    save: SaveOnboardingStepBody,
  ): Promise<void> {
    if (await repositories.product.saveOnboardingStep(organizationId, save)) {
      return;
    }

    const product = await repositories.product.findByOrganizationId(organizationId);

    if (product !== null && product.onboardingStep !== null) {
      throw new HTTPException(httpStatus.CONFLICT, { message: errors.CONFLICT });
    }
  }

  public async startManually(
    organizationId: string,
    website: string | null | undefined,
  ): Promise<Product> {
    const site =
      typeof website === "string" ? await requireWebsite(organizationId, website, true) : website;

    for (let attempt = 0; attempt < UPDATE_TRIES; attempt += 1) {
      const product = await repositories.product.findByOrganizationId(organizationId);
      const subscription =
        await repositories.organizationSubscription.findByOrganizationId(organizationId);

      if (subscription !== null) {
        throw new HTTPException(httpStatus.CONFLICT, { message: errors.CONFLICT });
      }

      if (product === null) {
        await repositories.product.createIfOrganizationHasNone({
          id: site?.productId ?? randomUUID(),
          name: site?.name ?? "",
          onboardingStep: MANUAL_STEP,
          organizationId,
          status: "needs_description",
          url: site?.url ?? null,
        });
        continue;
      }

      const isFinished = isSetUp(product);

      const isOtherCompany =
        product.previewEndsAt !== null && product.url !== manualUrl(product, site);

      if (isFinished || isOtherCompany || isPlanningPreview(product)) {
        throw new HTTPException(httpStatus.CONFLICT, { message: errors.CONFLICT });
      }

      const changes = manualChanges(product, site);

      if (Object.keys(changes).length === 0) {
        return product;
      }

      const started = await repositories.product.updateIfUnchanged(product, changes);

      if (started !== null) {
        return started;
      }
    }

    throw new Error(`The product of organization ${organizationId} kept changing`);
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

      const isSettingUp = product.onboardingStep !== null && (await hasNeverPaid(product));
      const startsBuild = await owesBuild(product, changes);
      const updated = await this.updateIfUnchanged(product, changes, { isSettingUp, startsBuild });

      if (updated !== null) {
        await sendTargetingChange(product, updated);

        if (startsBuild) {
          const { description, icp, offer } = product;
          await startBuild(updated, { description, icp, offer });
        }

        if (changes.trackedEvents !== undefined) {
          await enqueue({ type: "events.plan", productId: updated.id });
        }

        if (changes.ownAccounts !== undefined && !isOnboarding(updated)) {
          await enqueue({ type: "accounts.sync", productId: updated.id });
        }

        if (isSettingUp && changes.name !== undefined) {
          await this.deps.nameOrganizationAfter(organizationId, changes.name);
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
    { isSettingUp, startsBuild }: UpdateMode,
  ): Promise<Product | null> {
    const isBuilding = product.status === "building";

    if (isBuilding && (isSettingUp || !isBuildStalled(product))) {
      throw new HTTPException(httpStatus.CONFLICT, { message: errors.PRODUCT_BUILDING });
    }

    const { offer, idealCustomer, tone, voice } = changes;
    const update: ProductUpdate = {
      ...(await this.websiteAndName(product, changes)),
      ...(product.onboardingStep === null ? {} : onboardingChanges(product, changes, isSettingUp)),
      ...(startsBuild ? buildChanges(product) : {}),
      ...(offer === undefined ? {} : { offer }),
      ...(idealCustomer === undefined ? {} : { icp: idealCustomer }),
      description: changes.description,
      voice: voice ?? (tone === undefined ? undefined : toneVoices[tone]),
      painPoints: changes.painPoints,
      exclusions: changes.exclusions,
      competitors: changes.competitors,
      industry: changes.industry,
      keyFeatures: changes.keyFeatures,
      socialProof: changes.socialProof,
      campaignGoal: changes.campaignGoal,
      tone,
      ownAccounts:
        changes.ownAccounts === undefined
          ? undefined
          : savedAccounts(product.ownAccounts, changes.ownAccounts),
      trackedEvents: changes.trackedEvents,
      targetTitles: changes.targetTitles,
      targetIndustries: changes.targetIndustries,
      targetLocations: changes.targetLocations,
      targetCompanyTypes: changes.targetCompanyTypes,
      targetCompanySizes: changes.targetCompanySizes,
      keywords: changes.keywords,
    };

    if (isBuilding && !startsBuild) {
      const isStored = await repositories.product.saveProgress(product, update);
      return isStored ? repositories.product.findById(product.id) : null;
    }

    return repositories.product.updateIfUnchanged(product, update);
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

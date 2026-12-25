import type { Product } from "@huglead/db";
import type { ProfileDraftDto, TargetingDraftDto } from "@huglead/shared/dtos";
import type { DailyCount } from "../engine/preview/daily-counts.js";
import { isBuildStalled } from "../engine/profile/build-stalled.js";
import type { ProfileDraft } from "../engine/profile/draft-profile.js";
import type { CustomerTargets } from "../engine/profile/write-customer.js";
import type { VendorSecret } from "../engine/sources/registry.js";
import { askVendor, findSetup, type SetupRefusal, type SetupRequest } from "./setup-request.js";

export interface ProductDraftServiceDeps {
  draftProfile: (product: Product) => Promise<ProfileDraft | null>;
  draftTargets: (product: Product) => Promise<CustomerTargets | null>;
}

type DraftOutcome<Draft> =
  | { draft: Draft; status: "written" }
  | SetupRefusal<"limit_reached" | "not_allowed" | "not_ready" | "not_understood" | "unavailable">;

interface DraftOrder<Draft> {
  isWritable: (product: Product) => boolean;
  name: Extract<DailyCount, "profileDraft" | "targetingDraft">;
  secrets: readonly VendorSecret[];
  write: (product: Product) => Promise<Draft | null>;
}

async function writeDraft<Draft>(
  request: SetupRequest,
  { isWritable, name, secrets, write }: DraftOrder<Draft>,
): Promise<DraftOutcome<Draft>> {
  const setup = await findSetup(request);

  if (setup === null || setup.run !== null) {
    return { reason: "not_allowed", status: "refused" };
  }

  const { product } = setup;

  const isBuilding = product.status === "building" && !isBuildStalled(product);

  if (isBuilding || !isWritable(product)) {
    return { reason: "not_ready", status: "refused" };
  }

  const outcome = await askVendor(request, setup, {
    ask: () => write(product),
    name,
    secrets,
  });

  if (outcome.status === "refused") {
    return outcome;
  }

  return outcome.answer === null
    ? { reason: "not_understood", status: "refused" }
    : { draft: outcome.answer, status: "written" };
}

export class ProductDraftService {
  public constructor(private readonly deps: ProductDraftServiceDeps) {}

  public async writeProfile(
    request: SetupRequest,
    description: string | null,
  ): Promise<ProfileDraftDto> {
    return writeDraft(request, {
      isWritable: ({ url }) => url !== null || description !== null,
      name: "profileDraft",
      secrets:
        description === null
          ? ["OPENROUTER_API_KEY", "CONTEXT_DEV_API_KEY"]
          : ["OPENROUTER_API_KEY"],
      write: (product) => this.deps.draftProfile({ ...product, description }),
    });
  }

  public async writeTargets(request: SetupRequest): Promise<TargetingDraftDto> {
    return writeDraft(request, {
      isWritable: ({ description, offer }) => description !== null || offer !== "",
      name: "targetingDraft",
      secrets: ["OPENROUTER_API_KEY"],
      write: (product) => this.deps.draftTargets(product),
    });
  }
}

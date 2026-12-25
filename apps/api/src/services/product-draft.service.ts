import type { Product } from "@huglead/db";
import type { ProfileDraftDto, TargetingDraftDto } from "@huglead/shared/dtos";
import type { DailyCount } from "../engine/preview/daily-counts.js";
import type { ProfileDraft } from "../engine/profile/draft-profile.js";
import type { CustomerTargets } from "../engine/profile/write-customer.js";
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
  write: (product: Product) => Promise<Draft | null>;
}

async function writeDraft<Draft>(
  request: SetupRequest,
  { isWritable, name, write }: DraftOrder<Draft>,
): Promise<DraftOutcome<Draft>> {
  const setup = await findSetup(request);

  if (setup === null || setup.run !== null) {
    return { reason: "not_allowed", status: "refused" };
  }

  const { product } = setup;

  if (product.status === "building" || !isWritable(product)) {
    return { reason: "not_ready", status: "refused" };
  }

  const outcome = await askVendor(request, setup, {
    ask: () => write(product),
    name,
    secret: "OPENROUTER_API_KEY",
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
      write: (product) => this.deps.draftProfile({ ...product, description }),
    });
  }

  public async writeTargets(request: SetupRequest): Promise<TargetingDraftDto> {
    return writeDraft(request, {
      isWritable: ({ description, offer }) => description !== null || offer !== "",
      name: "targetingDraft",
      write: (product) => this.deps.draftTargets(product),
    });
  }
}

import { planKeys, time } from "@automark/shared/constants";
import type { PlanCatalogEntryDto } from "@automark/shared/dtos";
import { PlanCatalogResponseSchema } from "@automark/shared/dtos";
import { clientEnv } from "../env/client";
import { reportError } from "./error-reporting";

const PLAN_CATALOG_REVALIDATE_SECONDS = 300;
const PLAN_CATALOG_TIMEOUT_MS = 4 * time.ONE_SECOND;
const unavailableCatalog: ReadonlyArray<PlanCatalogEntryDto> = planKeys.map((plan) => ({
  plan,
  prices: { monthly: null, annual: null },
}));

export async function getPlanCatalog(): Promise<ReadonlyArray<PlanCatalogEntryDto>> {
  try {
    const response = await fetch(`${clientEnv.NEXT_PUBLIC_API_URL}/api/plans`, {
      headers: { accept: "application/json" },
      next: { revalidate: PLAN_CATALOG_REVALIDATE_SECONDS },
      signal: AbortSignal.timeout(PLAN_CATALOG_TIMEOUT_MS),
    });

    if (!response.ok) {
      throw new Error(`GET /api/plans answered ${response.status}`);
    }

    const parsed = PlanCatalogResponseSchema.safeParse(await response.json());

    if (!parsed.success) {
      throw new Error("GET /api/plans answered an unexpected body");
    }

    return parsed.data.data.plans;
  } catch (err) {
    reportError(err, { extra: { phase: "landing_plan_catalog" } });
    return unavailableCatalog;
  }
}

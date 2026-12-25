import { hugleadPlan } from "@huglead/shared/constants";
import { organizationPlan as organizationPlanConstants } from "../../constants/organization-plan.constant.js";
import { env } from "../../env.js";
import { reportError } from "../error-reporting.js";
import { onceWithTtl, type TtlReader } from "../once.js";
import type { PaddlePeriod, PaddlePriceSummary, PaddleProvider } from "./paddle-provider.js";
import { paddleProvider } from "./paddle-provider.js";

const MINOR_UNITS_PER_UNIT = 100;
const LOOKUP_KEY = `${hugleadPlan.KEY}_${hugleadPlan.INTERVAL}`;
const FORMER_LOOKUP_KEY = "team_month";
const NONE = "none";
const MISMATCHED_PRICE_ISSUE = "Paddle price does not match the plan";

type PriceTerm = readonly [name: string, actual: number | string, required: number | string];

function formatPeriod(period: PaddlePeriod | null): string {
  return period === null ? NONE : `${period.frequency} ${period.interval}`;
}

function currentLookupKey(lookupKey: string | null): string {
  return lookupKey === FORMER_LOOKUP_KEY ? LOOKUP_KEY : (lookupKey ?? NONE);
}

function findMismatches(price: PaddlePriceSummary): string[] {
  const terms: readonly PriceTerm[] = [
    ["lookup_key", currentLookupKey(price.lookupKey), LOOKUP_KEY],
    ["billing_cycle", formatPeriod(price.billingCycle), `1 ${hugleadPlan.INTERVAL}`],
    ["trial_period", formatPeriod(price.trialPeriod), NONE],
    ["quantity", `${price.quantityMinimum} to ${price.quantityMaximum}`, "1 to 1"],
    ["amount", price.amountMinor, hugleadPlan.PRICE.amount * MINOR_UNITS_PER_UNIT],
    ["currency", price.currency, hugleadPlan.PRICE.currency],
    ["country_prices", price.countryPriceCount, 0],
  ];

  return terms.flatMap(([name, actual, required]) =>
    actual === required ? [] : [`${name} is ${actual}, not ${required}`],
  );
}

export interface PlanPriceCatalogDeps {
  paddle: Pick<PaddleProvider, "isConfigured" | "listPrices">;
  productId: string | undefined;
  ttlMs: number;
}

export class PlanPriceCatalog {
  private readonly read: TtlReader<readonly string[]>;

  public constructor(private readonly deps: PlanPriceCatalogDeps) {
    this.read = onceWithTtl(() => this.fetchPlanPriceIds(), deps.ttlMs);
  }

  public async getCheckoutPriceId(): Promise<string | undefined> {
    const { value } = await this.read(true);
    return value[0];
  }

  public async isPlanPrice(priceId: string): Promise<boolean> {
    const first = await this.read();

    if (first.value.includes(priceId) || !first.cached) {
      return first.value.includes(priceId);
    }

    const refreshed = await this.read(true);
    return refreshed.value.includes(priceId);
  }

  private async fetchPlanPriceIds(): Promise<readonly string[]> {
    const { paddle, productId } = this.deps;

    if (productId === undefined || !paddle.isConfigured()) {
      return [];
    }

    const planPriceIds: string[] = [];

    for (const price of await paddle.listPrices(productId)) {
      const mismatches = findMismatches(price);

      if (mismatches.length === 0) {
        planPriceIds.push(price.id);
      } else {
        reportError(new Error(MISMATCHED_PRICE_ISSUE), {
          extra: { phase: "organization_plan_price_catalog", paddlePriceId: price.id, mismatches },
        });
      }
    }

    return planPriceIds;
  }
}

export const planPriceCatalog = new PlanPriceCatalog({
  paddle: paddleProvider,
  productId: env.PADDLE_ORGANIZATION_PLAN_PRODUCT_ID,
  ttlMs: organizationPlanConstants.PRICE_CATALOG_TTL_MS,
});

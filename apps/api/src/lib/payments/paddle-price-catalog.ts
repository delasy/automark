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
const FORMER_AMOUNTS: readonly number[] = [100];
const NONE = "none";
const MISMATCHED_PRICE_ISSUE = "Paddle price does not match the plan";

type PriceTerm = readonly [name: string, actual: number | string, required: number | string];

interface PlanPrices {
  checkoutPriceId: string | undefined;
  recognizedPriceIds: readonly string[];
}

function formatPeriod(period: PaddlePeriod | null): string {
  return period === null ? NONE : `${period.frequency} ${period.interval}`;
}

function currentLookupKey(lookupKey: string | null): string {
  return lookupKey === FORMER_LOOKUP_KEY ? LOOKUP_KEY : (lookupKey ?? NONE);
}

function findMismatches(price: PaddlePriceSummary, planAmount: number): string[] {
  const terms: readonly PriceTerm[] = [
    ["lookup_key", currentLookupKey(price.lookupKey), LOOKUP_KEY],
    ["billing_cycle", formatPeriod(price.billingCycle), `1 ${hugleadPlan.INTERVAL}`],
    ["trial_period", formatPeriod(price.trialPeriod), NONE],
    ["quantity", `${price.quantityMinimum} to ${price.quantityMaximum}`, "1 to 1"],
    ["amount", price.amountMinor, planAmount * MINOR_UNITS_PER_UNIT],
    ["currency", price.currency, hugleadPlan.PRICE.currency],
    ["country_prices", price.countryPriceCount, 0],
  ];

  return terms.flatMap(([name, actual, required]) =>
    actual === required ? [] : [`${name} is ${actual}, not ${required}`],
  );
}

function isFormerPlanPrice(price: PaddlePriceSummary): boolean {
  return FORMER_AMOUNTS.some((amount) => findMismatches(price, amount).length === 0);
}

export interface PlanPriceCatalogDeps {
  paddle: Pick<PaddleProvider, "isConfigured" | "listPrices">;
  productId: string | undefined;
  ttlMs: number;
}

export class PlanPriceCatalog {
  private readonly read: TtlReader<PlanPrices>;

  public constructor(private readonly deps: PlanPriceCatalogDeps) {
    this.read = onceWithTtl(() => this.fetchPlanPrices(), deps.ttlMs);
  }

  public async getCheckoutPriceId(): Promise<string | undefined> {
    const { value } = await this.read(true);
    return value.checkoutPriceId;
  }

  public async isPlanPrice(priceId: string): Promise<boolean> {
    const first = await this.read();
    const recognized = first.value.recognizedPriceIds.includes(priceId);

    if (recognized || !first.cached) {
      return recognized;
    }

    const refreshed = await this.read(true);
    return refreshed.value.recognizedPriceIds.includes(priceId);
  }

  private async fetchPlanPrices(): Promise<PlanPrices> {
    const { paddle, productId } = this.deps;

    if (productId === undefined || !paddle.isConfigured()) {
      return { checkoutPriceId: undefined, recognizedPriceIds: [] };
    }

    let checkoutPriceId: string | undefined;
    const recognizedPriceIds: string[] = [];

    for (const price of await paddle.listPrices(productId)) {
      const mismatches = findMismatches(price, hugleadPlan.PRICE.amount);

      if (mismatches.length === 0) {
        checkoutPriceId ??= price.id;
        recognizedPriceIds.push(price.id);
      } else if (isFormerPlanPrice(price)) {
        recognizedPriceIds.push(price.id);
      } else {
        reportError(new Error(MISMATCHED_PRICE_ISSUE), {
          extra: { phase: "organization_plan_price_catalog", paddlePriceId: price.id, mismatches },
        });
      }
    }

    return { checkoutPriceId, recognizedPriceIds };
  }
}

export const planPriceCatalog = new PlanPriceCatalog({
  paddle: paddleProvider,
  productId: env.PADDLE_ORGANIZATION_PLAN_PRODUCT_ID,
  ttlMs: organizationPlanConstants.PRICE_CATALOG_TTL_MS,
});

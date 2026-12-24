import type { BillingInterval, SelfServeTeamPlanKey } from "@huglead/shared/constants";
import { billingIntervals, e2e, selfServePlanKeys } from "@huglead/shared/constants";
import { teamPlan as teamPlanConstants } from "../../constants/team-plan.constant.js";
import { env } from "../../env.js";
import { reportError } from "../error-reporting.js";
import { onceWithTtl, type TtlReader } from "../once.js";
import type { PaddlePriceSummary, PaddleProvider } from "./paddle-provider.js";
import { paddleProvider } from "./paddle-provider.js";

export interface PlanPriceView {
  amount: number;
  currency: string;
}

export interface PlanIntervalPrices {
  monthly: PlanPriceView | null;
  annual: PlanPriceView | null;
}

export type SelfServePlanPrices = Readonly<Record<SelfServeTeamPlanKey, PlanIntervalPrices>>;

export interface PlanSelection {
  plan: SelfServeTeamPlanKey;
  interval: BillingInterval;
}

const MINOR_UNITS_PER_UNIT = 100;
const NO_INTERVAL_PRICES: PlanIntervalPrices = { monthly: null, annual: null };

const NO_PRICES: SelfServePlanPrices = {
  solo: NO_INTERVAL_PRICES,
  team: NO_INTERVAL_PRICES,
  business: NO_INTERVAL_PRICES,
};

function toLookupKey(selection: PlanSelection): string {
  return `${selection.plan}_${selection.interval}`;
}

const PLAN_SELECTIONS: ReadonlyMap<string, PlanSelection> = new Map(
  selfServePlanKeys.flatMap((plan) =>
    billingIntervals.map((interval): [string, PlanSelection] => {
      const selection: PlanSelection = { plan, interval };
      return [toLookupKey(selection), selection];
    }),
  ),
);

interface CatalogSnapshot {
  priceIds: ReadonlyMap<string, string>;
  prices: SelfServePlanPrices;
  selectionsByPriceId: ReadonlyMap<string, PlanSelection>;
}

function isValidPrice(price: PaddlePriceSummary, selection: PlanSelection): boolean {
  const cycle = price.billingCycle;

  return (
    cycle !== null &&
    cycle.interval === selection.interval &&
    cycle.frequency === 1 &&
    price.quantityMinimum === 1 &&
    price.quantityMaximum === 1 &&
    price.trialPeriod === null
  );
}

function toPriceView(price: PaddlePriceSummary): PlanPriceView {
  return { amount: price.amountMinor / MINOR_UNITS_PER_UNIT, currency: price.currency };
}

export interface PlanPriceCatalogDeps {
  paddle: Pick<PaddleProvider, "isConfigured" | "listRecurringPrices">;
  productId: string | undefined;
  ttlMs: number;
}

export class PlanPriceCatalog {
  private readonly read: TtlReader<CatalogSnapshot>;

  public constructor(private readonly deps: PlanPriceCatalogDeps) {
    this.read = onceWithTtl(() => this.fetch(), deps.ttlMs);
  }

  public async getPriceId(selection: PlanSelection): Promise<string | undefined> {
    const { value } = await this.read();
    return value.priceIds.get(toLookupKey(selection));
  }

  public async getPlanSelectionForPriceId(priceId: string): Promise<PlanSelection | undefined> {
    const first = await this.read();
    const hit = first.value.selectionsByPriceId.get(priceId);

    if (hit !== undefined) {
      return hit;
    }

    if (!first.cached) {
      return undefined;
    }

    const refreshed = await this.read(true);
    return refreshed.value.selectionsByPriceId.get(priceId);
  }

  public async listPrices(): Promise<SelfServePlanPrices> {
    try {
      const { value } = await this.read();

      return value.prices;
    } catch (err) {
      reportError(err, { extra: { phase: "team_plan_price_catalog" } });
      return NO_PRICES;
    }
  }

  private async fetch(): Promise<CatalogSnapshot> {
    const found = new Map<string, PaddlePriceSummary>();
    const selectionsByPriceId = new Map<string, PlanSelection>();

    for (const price of await this.load()) {
      const selection = PLAN_SELECTIONS.get(price.lookupKey);

      if (selection === undefined || !isValidPrice(price, selection)) {
        continue;
      }

      selectionsByPriceId.set(price.id, selection);

      if (!found.has(price.lookupKey)) {
        found.set(price.lookupKey, price);
      }
    }

    const viewFor = (plan: SelfServeTeamPlanKey, interval: BillingInterval) => {
      const price = found.get(toLookupKey({ plan, interval }));
      return price === undefined ? null : toPriceView(price);
    };

    const pricesFor = (plan: SelfServeTeamPlanKey): PlanIntervalPrices => ({
      monthly: viewFor(plan, "month"),
      annual: viewFor(plan, "year"),
    });

    return {
      priceIds: new Map([...found].map(([lookupKey, price]) => [lookupKey, price.id])),
      prices: { solo: pricesFor("solo"), team: pricesFor("team"), business: pricesFor("business") },
      selectionsByPriceId,
    };
  }

  private async load(): Promise<readonly PaddlePriceSummary[]> {
    const productId = this.deps.productId;

    if (productId === undefined || !this.deps.paddle.isConfigured()) {
      return [];
    }

    return this.deps.paddle.listRecurringPrices(productId);
  }
}

export const planPriceCatalog = new PlanPriceCatalog({
  paddle: paddleProvider,
  productId: env.PADDLE_TEAM_PLAN_PRODUCT_ID,
  ttlMs: teamPlanConstants.PRICE_CATALOG_TTL_MS,
});

export function getSelfServePlanPrices(): Promise<SelfServePlanPrices> {
  return planPriceCatalog.listPrices();
}

export function getPlanPricesOrE2eFixture(): Promise<SelfServePlanPrices> {
  if (env.E2E && !paddleProvider.isConfigured()) {
    return Promise.resolve(e2e.PLAN_PRICES);
  }

  return planPriceCatalog.listPrices();
}

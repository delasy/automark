import type * as Constants from "@automark/shared/constants";
import type { PlanCatalogEntryDto } from "@automark/shared/dtos";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  enterpriseOfferSummary,
  findCatalogPrices,
  formatMemberCount,
  formatPlanCyclePrice,
  formatPlanCyclePriceUnit,
  formatPlanLimit,
  formatPlanMemberCap,
  formatPlanPrice,
  formatPlanPriceUnit,
  planFeatureRows,
  resolveIntervalPrice,
} from "../../src/lib/plan-display.util";

const MONTHLY = { amount: 49, currency: "USD" };
const ANNUAL = { amount: 490, currency: "USD" };

describe("formatMemberCount", () => {
  it("counts members without a cap", () => {
    expect(formatMemberCount(1, null)).toBe("1 member");
    expect(formatMemberCount(4, null)).toBe("4 members");
  });

  it("shows the count against the cap", () => {
    expect(formatMemberCount(3, 5)).toBe("3 of 5 members");
  });
});

describe("catalog prices", () => {
  it("picks the price of the billing interval", () => {
    const prices = { monthly: MONTHLY, annual: ANNUAL };

    expect(resolveIntervalPrice(prices, "month")).toBe(MONTHLY);
    expect(resolveIntervalPrice(prices, "year")).toBe(ANNUAL);
  });

  it("finds a plan's prices and has none for a missing plan", () => {
    const plans: PlanCatalogEntryDto[] = [
      { plan: "team", prices: { monthly: MONTHLY, annual: ANNUAL } },
    ];

    expect(findCatalogPrices(plans, "team")).toEqual({ monthly: MONTHLY, annual: ANNUAL });
    expect(findCatalogPrices(plans, "solo")).toEqual({ monthly: null, annual: null });
  });
});

describe("plan limits", () => {
  it("formats a cap, an unlimited cap and enterprise's custom cap", () => {
    expect(formatPlanLimit("solo", 3)).toBe("3");
    expect(formatPlanLimit("business", null)).toBe("Unlimited");
    expect(formatPlanLimit("enterprise", null)).toBe("Custom");
  });

  it("lists each plan's member row", () => {
    expect(planFeatureRows("solo")).toEqual([{ label: "Members", value: "1" }]);
    expect(planFeatureRows("business")).toEqual([{ label: "Members", value: "25" }]);
    expect(planFeatureRows("enterprise")).toEqual([{ label: "Members", value: "Custom" }]);
  });

  it("formats each plan's member cap", () => {
    expect(formatPlanMemberCap("solo")).toBe("1 member");
    expect(formatPlanMemberCap("team")).toBe("Up to 5 members");
    expect(formatPlanMemberCap("enterprise")).toBe("Custom members");
  });

  it("summarizes the enterprise offer from the largest self-serve member cap", () => {
    expect(enterpriseOfferSummary).toBe("25+ members, SSO, SLA");
  });
});

describe("plan prices", () => {
  it("formats a price, with the interval suffix for a cycle price", () => {
    expect(formatPlanPrice("team", MONTHLY)).toBe("$49");
    expect(formatPlanCyclePrice("team", MONTHLY, "month")).toBe("$49/mo");
    expect(formatPlanCyclePrice("team", ANNUAL, "year")).toBe("$490/yr");
  });

  it("says contact sales for enterprise and unavailable otherwise without a price", () => {
    expect(formatPlanPrice("enterprise", null)).toBe("Contact sales");
    expect(formatPlanPrice("team", null)).toBe("Unavailable");
    expect(formatPlanPrice(null, null)).toBe("Unavailable");
    expect(formatPlanCyclePrice("enterprise", null, "year")).toBe("Contact sales");
  });

  it("describes the price unit", () => {
    expect(formatPlanPriceUnit("team", MONTHLY)).toBe("per team / month");
    expect(formatPlanPriceUnit("enterprise", null)).toBe("custom pricing");
    expect(formatPlanPriceUnit("solo", null)).toBe("price unavailable");
    expect(formatPlanCyclePriceUnit("team", ANNUAL)).toBe("flat, per team");
    expect(formatPlanCyclePriceUnit("enterprise", null)).toBe("custom pricing");
  });
});

describe("with a different plan configuration", () => {
  afterEach(() => {
    vi.doUnmock("@automark/shared/constants");
    vi.resetModules();
  });

  it("summarizes the enterprise offer without a self-serve member cap", async () => {
    vi.resetModules();
    vi.doMock("@automark/shared/constants", async (importOriginal) => {
      const actual = await importOriginal<typeof Constants>();

      return {
        ...actual,
        planLimits: {
          ...actual.planLimits,
          business: { ...actual.planLimits.business, members: null },
        },
      };
    });
    const isolated = await import("../../src/lib/plan-display.util");

    expect(isolated.enterpriseOfferSummary).toBe("SSO, SLA");
  });
});

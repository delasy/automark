import type * as Constants from "@automark/shared/constants";
import { emails, errors, httpStatus, queryKeys } from "@automark/shared/constants";
import type { TeamRole } from "@automark/shared/dtos";
import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../src/lib/api-response";
import {
  OPEN_BILLING_LABEL,
  type PlanCapRefusal,
  formatBillingDate,
  formatPlanCap,
  formatPlanCapOrUnlimited,
  getPlanCapExceededResource,
  getPlanCapNotice,
  getPlanCapRefusal,
  invalidateTeamPlanOnCapError,
  isPlanLimitReachedError,
  planLimitUpgradeLink,
} from "../../src/lib/plan-limit.util";

const SWITCH_AT = "2026-12-28T12:00:00.000Z";
const NO_REFUSAL = { plan: null, scheduledDowngrade: null };

function capError(code: string, body?: unknown): ApiError {
  return new ApiError(code, httpStatus.FORBIDDEN, undefined, body);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-13T12:00:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("formatBillingDate", () => {
  it("shows a date this year without the year", () => {
    expect(formatBillingDate(SWITCH_AT)).toBe("Dec 28");
  });
});

describe("formatPlanCap", () => {
  it("names one or many members", () => {
    expect(formatPlanCap("members", 1)).toBe("1 member");
    expect(formatPlanCap("members", 5)).toBe("5 members");
  });

  it("says unlimited for a missing cap", () => {
    expect(formatPlanCapOrUnlimited("members", null)).toBe("unlimited members");
    expect(formatPlanCapOrUnlimited("members", 5)).toBe("5 members");
  });
});

describe("getPlanCapNotice", () => {
  it("tells the owner the scheduled downgrade holds the cap", () => {
    const notice = getPlanCapNotice("members", "owner", {
      plan: "team",
      scheduledDowngrade: { plan: "solo", effectiveAt: SWITCH_AT },
    });

    expect(notice).toEqual({
      message:
        "Your team switches to Solo on Dec 28, which includes 1 member. " +
        "Cancel the scheduled downgrade on the Billing page to add more.",
      upgrade: "billing",
    });
  });

  it("tells other members to ask the owner about the scheduled downgrade", () => {
    const notice = getPlanCapNotice("members", "member", {
      plan: "business",
      scheduledDowngrade: { plan: "team", effectiveAt: SWITCH_AT },
    });

    expect(notice).toEqual({
      message:
        "This team switches to Team on Dec 28, which includes 5 members. " +
        "Ask your team owner to cancel the scheduled downgrade.",
      upgrade: "none",
    });
  });

  it("ignores a scheduled change that has no cap on the resource", () => {
    const notice = getPlanCapNotice("members", "owner", {
      plan: "solo",
      scheduledDowngrade: { plan: "enterprise", effectiveAt: SWITCH_AT },
    });

    expect(notice).toEqual({
      message: "Your Solo plan includes 1 member. Upgrade to Team for up to 5 members.",
      upgrade: "billing",
    });
  });

  it("gives the generic headline when the plan is unknown", () => {
    expect(getPlanCapNotice("members", "owner", NO_REFUSAL)).toEqual({
      message: "Your plan's member limit is reached. Upgrade to add more.",
      upgrade: "billing",
    });
    expect(getPlanCapNotice("members", "admin", NO_REFUSAL)).toEqual({
      message: "Your plan's member limit is reached. Ask your team owner to upgrade.",
      upgrade: "none",
    });
  });

  it("hides the plan from members who can't manage the team", () => {
    expect(getPlanCapNotice("members", "member", { ...NO_REFUSAL, plan: "solo" })).toEqual({
      message: "Your plan's member limit is reached. Ask your team owner to upgrade.",
      upgrade: "none",
    });
  });

  it("gives the generic headline when the plan has no cap on the resource", () => {
    expect(getPlanCapNotice("members", "owner", { ...NO_REFUSAL, plan: "enterprise" })).toEqual({
      message: "Your plan's member limit is reached. Upgrade to add more.",
      upgrade: "billing",
    });
  });

  it("offers the next self-serve plan that raises the cap", () => {
    expect(getPlanCapNotice("members", "admin", { ...NO_REFUSAL, plan: "team" })).toEqual({
      message:
        "This team's Team plan includes 5 members. Ask your team owner to upgrade to Business for up to 25 members.",
      upgrade: "none",
    });
  });

  it("points to Enterprise past the largest self-serve cap", () => {
    const refusal: PlanCapRefusal = { ...NO_REFUSAL, plan: "business" };
    const roles: TeamRole[] = ["owner", "admin"];

    expect(roles.map((role) => getPlanCapNotice("members", role, refusal))).toEqual([
      {
        message: "Your Business plan includes 25 members. Contact sales about Enterprise.",
        upgrade: "sales",
      },
      {
        message:
          "This team's Business plan includes 25 members. Ask your team owner to upgrade to Enterprise.",
        upgrade: "none",
      },
    ]);
  });
});

describe("with an uncapped self-serve plan", () => {
  afterEach(() => {
    vi.doUnmock("@automark/shared/constants");
    vi.resetModules();
  });

  it("offers unlimited members on the next plan", async () => {
    vi.resetModules();
    vi.doMock("@automark/shared/constants", async (importOriginal) => {
      const actual = await importOriginal<typeof Constants>();
      const planLimits = { ...actual.planLimits, business: { members: null } };

      return {
        ...actual,
        planLimits,
        nextPlanUp: () => "business",
      };
    });
    const isolated = await import("../../src/lib/plan-limit.util");

    expect(isolated.getPlanCapNotice("members", "owner", { ...NO_REFUSAL, plan: "team" })).toEqual({
      message: "Your Team plan includes 5 members. Upgrade to Business for unlimited members.",
      upgrade: "billing",
    });
  });
});

describe("planLimitUpgradeLink", () => {
  it("links billing, sales or nothing", () => {
    expect(planLimitUpgradeLink("billing", "automark")).toEqual({
      href: "/automark/settings/billing",
      label: OPEN_BILLING_LABEL,
    });
    expect(planLimitUpgradeLink("sales", "automark")).toEqual({
      href: `mailto:${emails.sales}`,
      label: "Contact sales",
    });
    expect(planLimitUpgradeLink("none", "automark")).toBeNull();
  });
});

describe("plan errors", () => {
  it("recognizes the plan limit error", () => {
    expect(isPlanLimitReachedError(capError(errors.PLAN_LIMIT_REACHED))).toBe(true);
    expect(isPlanLimitReachedError(capError(errors.PLAN_MEMBER_CAP_EXCEEDED))).toBe(false);
    expect(isPlanLimitReachedError(new Error(errors.PLAN_LIMIT_REACHED))).toBe(false);
  });

  it("maps a cap error to its resource", () => {
    expect(getPlanCapExceededResource(capError(errors.PLAN_MEMBER_CAP_EXCEEDED))).toBe("members");
    expect(getPlanCapExceededResource(capError(errors.PLAN_LIMIT_REACHED))).toBeNull();
    expect(getPlanCapExceededResource(new Error(errors.PLAN_MEMBER_CAP_EXCEEDED))).toBeNull();
  });

  it("refreshes the team plan only after a cap error", () => {
    const queryClient = new QueryClient();
    const key = queryKeys.teamPlan("team_1");
    queryClient.setQueryData(key, { plan: "solo" });

    invalidateTeamPlanOnCapError(queryClient, capError(errors.PLAN_LIMIT_REACHED), "team_1");
    expect(queryClient.getQueryState(key)?.isInvalidated).toBe(false);

    invalidateTeamPlanOnCapError(queryClient, capError(errors.PLAN_MEMBER_CAP_EXCEEDED), "team_1");
    expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
  });

  it("reads the plan and scheduled downgrade from a refusal body", () => {
    const body = { success: false, message: errors.PLAN_LIMIT_REACHED, plan: "team" };
    const downgrade = { plan: "solo", effectiveAt: SWITCH_AT };

    expect(getPlanCapRefusal(capError(errors.PLAN_LIMIT_REACHED, body))).toEqual({
      plan: "team",
      scheduledDowngrade: null,
    });
    expect(
      getPlanCapRefusal(
        capError(errors.PLAN_LIMIT_REACHED, { ...body, scheduledDowngrade: downgrade }),
      ),
    ).toEqual({ plan: "team", scheduledDowngrade: downgrade });
  });

  it("knows nothing about an unrecognized refusal", () => {
    expect(getPlanCapRefusal(capError(errors.PLAN_LIMIT_REACHED, { plan: "team" }))).toEqual(
      NO_REFUSAL,
    );
    expect(getPlanCapRefusal(new Error("boom"))).toEqual(NO_REFUSAL);
  });
});

import type { OrganizationAccessProjection, OrganizationSubscription, Prisma } from "@huglead/db";
import { errors, httpStatus } from "@huglead/shared/constants";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockDeep } from "vitest-mock-extended";

const { mockRepositories } = vi.hoisted(() => ({
  mockRepositories: {
    organizationSubscription: {
      findByOrganizationId: vi.fn<(organizationId: string, tx?: unknown) => Promise<unknown>>(),
    },
  },
}));

vi.mock("@huglead/db", () => ({
  repositories: mockRepositories,
}));

const { OrganizationAccessRestrictedError, OrganizationPlanService, organizationNeedsOnboarding } =
  await import("../../../src/services/organization-plan.service.js");

const accessRow: OrganizationAccessProjection = { id: "t_1", subscription: null };

const paidAccessRow: OrganizationAccessProjection = {
  ...accessRow,
  subscription: { plan: "organization", status: "active" },
};

const baseSubscription: OrganizationSubscription = {
  id: "ts_1",
  organizationId: "t_1",
  plan: "organization",
  paddleSubscriptionId: "sub_1",
  status: "active",
  currentPeriodStart: new Date("2026-07-01T00:00:00.000Z"),
  currentPeriodEnd: new Date("2026-08-01T00:00:00.000Z"),
  billingInterval: "month",
  pendingPlan: null,
  pendingBillingInterval: null,
  pendingCancel: false,
  pendingEffectiveAt: null,
  lastPaddleEventAt: null,
  createdAt: new Date("2026-07-01T00:00:00.000Z"),
  updatedAt: new Date("2026-07-01T00:00:00.000Z"),
};

type PlanService = InstanceType<typeof OrganizationPlanService>;

function makeService(): PlanService {
  return new OrganizationPlanService();
}

beforeEach(() => {
  vi.clearAllMocks();
  mockRepositories.organizationSubscription.findByOrganizationId.mockResolvedValue(null);
});

function thrownBy(run: () => void): unknown {
  try {
    run();
  } catch (err) {
    return err;
  }

  return null;
}

describe("organizationNeedsOnboarding", () => {
  it("is true only while the organization has no subscription row", () => {
    expect(organizationNeedsOnboarding({ subscription: null })).toBe(true);
    expect(
      organizationNeedsOnboarding({ subscription: { plan: "organization", status: "canceled" } }),
    ).toBe(false);
  });
});

describe("OrganizationPlanService.assertAccessible", () => {
  it("passes an access row for an organization on an active plan, reading nothing", () => {
    const service: PlanService = makeService();

    expect(() => {
      service.assertAccessible(paidAccessRow);
    }).not.toThrow();
    expect(mockRepositories.organizationSubscription.findByOrganizationId).not.toHaveBeenCalled();
  });

  it("refuses an access row for an organization without a plan with 402", () => {
    const service: PlanService = makeService();
    const err = thrownBy(() => {
      service.assertAccessible(accessRow);
    });

    expect(err).toBeInstanceOf(OrganizationAccessRestrictedError);
    expect(err).toMatchObject({
      status: httpStatus.PAYMENT_REQUIRED,
      message: errors.ORGANIZATION_ACCESS_RESTRICTED,
      organizationId: "t_1",
    });
  });

  it("refuses a missing access row as a deleted organization with 404", () => {
    const service: PlanService = makeService();

    expect(
      thrownBy(() => {
        service.assertAccessible(null);
      }),
    ).toMatchObject({ status: httpStatus.NOT_FOUND });
  });
});

describe("OrganizationPlanService.resolveAccessState", () => {
  it.each(["trialing", "active", "past_due"] as const)(
    "reads a %s organization as normal",
    (status) => {
      expect(
        makeService().resolveAccessState({ subscription: { plan: "organization", status } }),
      ).toBe("normal");
    },
  );

  it.each(["paused", "canceled"] as const)("reads a %s organization as restricted", (status) => {
    expect(
      makeService().resolveAccessState({ subscription: { plan: "organization", status } }),
    ).toBe("restricted");
  });

  it("reads an organization with no subscription as restricted", () => {
    expect(makeService().resolveAccessState(accessRow)).toBe("restricted");
  });
});

describe("OrganizationPlanService.assertOrganizationAccessible", () => {
  const tx = mockDeep<Prisma.TransactionClient>();

  it.each(["trialing", "active", "past_due"] as const)(
    "passes an organization whose subscription is %s, read on the caller's client",
    async (status) => {
      mockRepositories.organizationSubscription.findByOrganizationId.mockResolvedValueOnce({
        ...baseSubscription,
        status,
      });

      await expect(makeService().assertOrganizationAccessible("t_1", tx)).resolves.toBeUndefined();
      expect(
        mockRepositories.organizationSubscription.findByOrganizationId,
      ).toHaveBeenCalledExactlyOnceWith("t_1", tx);
    },
  );

  it.each([
    ["no subscription", null],
    ["a paused subscription", { ...baseSubscription, status: "paused" }],
    ["a canceled subscription", { ...baseSubscription, status: "canceled" }],
  ])("refuses an organization with %s with 402", async (_label, subscription) => {
    mockRepositories.organizationSubscription.findByOrganizationId.mockResolvedValueOnce(
      subscription,
    );

    await expect(makeService().assertOrganizationAccessible("t_1", tx)).rejects.toMatchObject({
      status: httpStatus.PAYMENT_REQUIRED,
      message: errors.ORGANIZATION_ACCESS_RESTRICTED,
      organizationId: "t_1",
    });
  });
});

describe("OrganizationPlanService.getPlanView", () => {
  it("describes an organization with no subscription row as restricted", async () => {
    expect(await makeService().getPlanView("t_1")).toEqual({
      accessState: "restricted",
      status: null,
      currentPeriodStart: null,
      currentPeriodEnd: null,
      cancelsAt: null,
    });
  });

  it("carries the period and the date a scheduled cancellation takes effect", async () => {
    const effectiveAt = new Date("2026-08-01T00:00:00.000Z");
    mockRepositories.organizationSubscription.findByOrganizationId.mockResolvedValueOnce({
      ...baseSubscription,
      pendingCancel: true,
      pendingEffectiveAt: effectiveAt,
    });

    expect(await makeService().getPlanView("t_1")).toEqual({
      accessState: "normal",
      status: "active",
      currentPeriodStart: baseSubscription.currentPeriodStart,
      currentPeriodEnd: baseSubscription.currentPeriodEnd,
      cancelsAt: effectiveAt,
    });
  });

  it("reads a date left behind without a cancellation as nothing scheduled", async () => {
    mockRepositories.organizationSubscription.findByOrganizationId.mockResolvedValueOnce({
      ...baseSubscription,
      pendingEffectiveAt: new Date("2026-08-01T00:00:00.000Z"),
    });

    expect(await makeService().getPlanView("t_1")).toMatchObject({ cancelsAt: null });
  });
});

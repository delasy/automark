import type {
  Organization,
  OrganizationSubscription,
  OrganizationWithViewerAccess,
  Prisma,
  User,
} from "@huglead/db";
import { errors, httpStatus, limits } from "@huglead/shared/constants";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockDeep } from "vitest-mock-extended";
import type { OrganizationServiceDeps } from "../../../src/services/organization.service.js";

interface NewOrganization {
  id: string;
  name: string;
  slug: string;
}

const { mockTx, mockRepositories, mockReportError, mockRunSequential } = await vi.hoisted(
  async () => {
    const { mockDeep } = await import("vitest-mock-extended");

    return {
      mockTx: mockDeep<Prisma.TransactionClient>(),
      mockReportError: vi.fn(),
      mockRunSequential: vi.fn<(run: (tx: unknown) => Promise<unknown>) => Promise<unknown>>(),
      mockRepositories: {
        organization: {
          listForUser: vi.fn<(userId: string, tx?: unknown) => Promise<unknown[]>>(),
          listWithAccessAndLastOrganizationForUser: vi.fn<
            (userId: string) => Promise<{
              lastOrganizationId: string | null;
              organizations: OrganizationWithViewerAccess[];
            }>
          >(),
          findById: vi.fn<(id: string, tx?: unknown) => Promise<unknown>>(),
          countActiveBySlug:
            vi.fn<(slug: string, exclude: string | undefined, tx?: unknown) => Promise<number>>(),
          create: vi.fn<(data: unknown, tx?: unknown) => Promise<unknown>>(),
          createForOwnerWithinLimit:
            vi.fn<
              (
                data: NewOrganization,
                userId: string,
                limits: { total: number; unpaid: number },
                tx?: unknown,
              ) => Promise<unknown>
            >(),
          update: vi.fn<(id: string, data: unknown, tx?: unknown) => Promise<unknown>>(),
          softDelete: vi.fn<(id: string, tx?: unknown) => Promise<void>>(),
        },
        organizationMember: {
          deleteByOrganization: vi.fn<(organizationId: string, tx?: unknown) => Promise<void>>(),
        },
        organizationSubscription: {
          create: vi.fn<(data: unknown, tx?: unknown) => Promise<unknown>>(),
          findByOrganizationId:
            vi.fn<
              (organizationId: string, tx?: unknown) => Promise<OrganizationSubscription | null>
            >(),
          update: vi.fn<(id: string, data: unknown, tx?: unknown) => Promise<unknown>>(),
        },
        user: {
          findById: vi.fn<(id: string, tx?: unknown) => Promise<unknown>>(),
          updateLastOrganization:
            vi.fn<(id: string, organizationId: string | null, tx?: unknown) => Promise<unknown>>(),
        },
      },
    };
  },
);

vi.mock("../../../src/lib/error-reporting.js", () => ({ reportError: mockReportError }));

vi.mock("@huglead/db", () => ({
  runNonAtomicSequence: mockRunSequential,
  repositories: mockRepositories,
  OrganizationRole: { owner: "owner", admin: "admin", member: "member" },
}));

const { OrganizationService } = await import("../../../src/services/organization.service.js");

const baseOrganization: Organization = {
  id: "t_1",
  name: "Alpha",
  slug: "alpha",
  onboardingPlan: null,
  onboardingBillingInterval: null,
  logoKey: null,
  previewUsedAt: null,
  createdAt: new Date("2026-04-01T00:00:00.000Z"),
  updatedAt: new Date("2026-04-01T00:00:00.000Z"),
  deletedAt: null,
};

const otherOrganization: Organization = { ...baseOrganization, id: "t_2", slug: "beta" };

const baseOrganizationWithRole = { ...baseOrganization, members: [{ role: "owner" as const }] };

const baseUser: User = {
  id: "u_1",
  name: "Alice",
  email: "alice@example.com",
  emailVerified: true,
  image: null,
  lastOrganizationId: "t_1",
  paddleCustomerId: null,
  trialUsedAt: null,
  createdAt: new Date("2026-04-01T00:00:00.000Z"),
  updatedAt: new Date("2026-04-01T00:00:00.000Z"),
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

const paddle = mockDeep<OrganizationServiceDeps["paddle"]>();
const organizationLogo = mockDeep<OrganizationServiceDeps["organizationLogo"]>();

function makeOrganizationService(): InstanceType<typeof OrganizationService> {
  return new OrganizationService({ paddle, organizationLogo });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockRepositories.organization.createForOwnerWithinLimit.mockImplementation(
    async (data, userId, { total }, tx) => {
      const organizations = await mockRepositories.organization.listForUser(userId, tx);

      if (organizations.length >= total) {
        return null;
      }

      return mockRepositories.organization.create(data, tx);
    },
  );
  mockRepositories.organizationSubscription.findByOrganizationId.mockResolvedValue(null);
  paddle.cancelSubscriptionImmediately.mockResolvedValue({
    customerId: "ctm_buyer",
    status: "canceled",
    priceId: "pri_organization",
    currentPeriodStart: new Date("2026-07-01T00:00:00.000Z"),
    currentPeriodEnd: new Date("2026-08-01T00:00:00.000Z"),
    scheduledChange: null,
  });
  mockRunSequential.mockImplementation(async (cb) => {
    if (typeof cb === "function") {
      return cb(mockTx);
    }

    return cb;
  });
});

describe("OrganizationService.create", () => {
  it("creates the organization for its owner and makes it their last organization, with no subscription", async () => {
    mockRepositories.organization.listForUser.mockResolvedValueOnce([]);
    mockRepositories.organization.countActiveBySlug.mockResolvedValueOnce(0);
    mockRepositories.organization.create.mockResolvedValueOnce(baseOrganization);

    await expect(makeOrganizationService().create("u_1", "Alpha", "alpha")).resolves.toBe(
      baseOrganization,
    );

    expect(mockRepositories.organization.createForOwnerWithinLimit).toHaveBeenCalledWith(
      { id: expect.any(String), name: "Alpha", slug: "alpha" },
      "u_1",
      {
        total: limits.MAX_ORGANIZATIONS_PER_USER,
        unpaid: limits.MAX_UNPAID_ORGANIZATIONS_PER_USER,
      },
      mockTx,
    );
    expect(mockRepositories.user.updateLastOrganization).toHaveBeenCalledWith("u_1", "t_1", mockTx);
    expect(mockRepositories.organizationSubscription.create).not.toHaveBeenCalled();
  });

  it("gives an E2E fixture organization an active monthly Organization subscription for one month", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-31T12:00:00.000Z"));
    mockRepositories.organization.listForUser.mockResolvedValueOnce([]);
    mockRepositories.organization.create.mockResolvedValueOnce(baseOrganization);

    try {
      await makeOrganizationService().create("u_1", "Alpha", "alpha", {
        fixtureSubscription: true,
      });
    } finally {
      vi.useRealTimers();
    }

    expect(mockRepositories.organizationSubscription.create).toHaveBeenCalledExactlyOnceWith(
      {
        organizationId: "t_1",
        plan: "organization",
        paddleSubscriptionId: "sub_e2e_t_1",
        status: "active",
        billingInterval: "month",
        currentPeriodStart: new Date("2026-10-31T12:00:00.000Z"),
        currentPeriodEnd: new Date("2026-12-01T12:00:00.000Z"),
      },
      mockTx,
    );
  });

  it("throws 400 INVALID_DATA when the slug format is invalid", async () => {
    await expect(makeOrganizationService().create("u_1", "Alpha", "-bad-")).rejects.toMatchObject({
      status: httpStatus.BAD_REQUEST,
      message: errors.INVALID_DATA,
    });
    expect(mockRunSequential).not.toHaveBeenCalled();
  });

  it("throws 409 CONFLICT when the user is at the organization limit", async () => {
    mockRepositories.organization.countActiveBySlug.mockResolvedValueOnce(0);
    mockRepositories.organization.listForUser.mockResolvedValueOnce(
      new Array<unknown>(limits.MAX_ORGANIZATIONS_PER_USER).fill(baseOrganizationWithRole),
    );

    await expect(makeOrganizationService().create("u_1", "Alpha", "alpha")).rejects.toMatchObject({
      status: httpStatus.CONFLICT,
      message: errors.CONFLICT,
    });
    expect(mockRepositories.organization.create).not.toHaveBeenCalled();
  });
});

describe("OrganizationService.ensureForUser", () => {
  const ownedOrganization: OrganizationWithViewerAccess = {
    ...baseOrganization,
    members: [{ role: "owner" }],
    subscription: null,
  };
  const noOrganizations = { lastOrganizationId: null, organizations: [] };

  it("tries another slug when the first one is taken", async () => {
    mockRepositories.organization.listWithAccessAndLastOrganizationForUser
      .mockResolvedValueOnce(noOrganizations)
      .mockResolvedValueOnce(noOrganizations)
      .mockResolvedValueOnce({ lastOrganizationId: "t_1", organizations: [ownedOrganization] });
    mockRepositories.organization.createForOwnerWithinLimit
      .mockReset()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(baseOrganization);

    await expect(makeOrganizationService().ensureForUser("u_1", "Alice")).resolves.toBe(
      ownedOrganization,
    );

    const tried = mockRepositories.organization.createForOwnerWithinLimit.mock.calls.map(
      ([data]) => data,
    );
    expect(tried[0]).toEqual({
      id: expect.any(String),
      name: "Alice's organization",
      slug: expect.stringMatching(/^org-[0-9a-f]{8}$/),
    });
    expect(new Set(tried.map(({ slug }) => slug)).size).toBe(2);
  });

  it("returns the organization a parallel call created first instead of adding one", async () => {
    mockRepositories.organization.listWithAccessAndLastOrganizationForUser
      .mockResolvedValueOnce(noOrganizations)
      .mockResolvedValueOnce({ lastOrganizationId: null, organizations: [ownedOrganization] });
    mockRepositories.organization.createForOwnerWithinLimit.mockReset().mockResolvedValueOnce(null);

    await expect(makeOrganizationService().ensureForUser("u_1", "Alice")).resolves.toBe(
      ownedOrganization,
    );

    expect(mockRepositories.organization.createForOwnerWithinLimit).toHaveBeenCalledTimes(1);
    expect(mockRepositories.user.updateLastOrganization).not.toHaveBeenCalled();
  });

  it("fails instead of retrying forever when every slug is taken", async () => {
    mockRepositories.organization.listWithAccessAndLastOrganizationForUser.mockResolvedValue(
      noOrganizations,
    );
    mockRepositories.organization.createForOwnerWithinLimit.mockReset().mockResolvedValue(null);

    await expect(makeOrganizationService().ensureForUser("u_1", "Alice")).rejects.toThrow(
      "No free slug",
    );
  });
});

describe("OrganizationService.update", () => {
  it("updates the name only when no slug is provided", async () => {
    mockRepositories.organization.findById.mockResolvedValueOnce(baseOrganization);
    const updated = { ...baseOrganization, name: "Renamed" };
    mockRepositories.organization.update.mockResolvedValueOnce(updated);

    const result = await makeOrganizationService().update("t_1", { name: "Renamed" });

    expect(mockRepositories.organization.update).toHaveBeenCalledWith(
      "t_1",
      { name: "Renamed" },
      mockTx,
    );
    expect(mockRepositories.organization.countActiveBySlug).not.toHaveBeenCalled();
    expect(result).toBe(updated);
  });

  it("re-checks uniqueness and updates the slug when it changes", async () => {
    mockRepositories.organization.findById.mockResolvedValueOnce(baseOrganization);
    mockRepositories.organization.countActiveBySlug.mockResolvedValueOnce(0);
    const updated = { ...baseOrganization, slug: "beta" };
    mockRepositories.organization.update.mockResolvedValueOnce(updated);

    const result = await makeOrganizationService().update("t_1", { slug: "beta" });

    expect(mockRepositories.organization.countActiveBySlug).toHaveBeenCalledWith(
      "beta",
      "t_1",
      mockTx,
    );
    expect(mockRepositories.organization.update).toHaveBeenCalledWith(
      "t_1",
      { slug: "beta" },
      mockTx,
    );
    expect(result).toBe(updated);
  });

  it("skips the uniqueness check when the slug is unchanged", async () => {
    mockRepositories.organization.findById.mockResolvedValueOnce(baseOrganization);
    mockRepositories.organization.update.mockResolvedValueOnce(baseOrganization);

    await makeOrganizationService().update("t_1", { slug: "alpha" });

    expect(mockRepositories.organization.countActiveBySlug).not.toHaveBeenCalled();
    expect(mockRepositories.organization.update).toHaveBeenCalledWith(
      "t_1",
      { slug: "alpha" },
      mockTx,
    );
  });

  it("throws 404 NOT_FOUND when the organization does not exist", async () => {
    mockRepositories.organization.findById.mockResolvedValueOnce(null);

    await expect(
      makeOrganizationService().update("t_missing", { name: "X" }),
    ).rejects.toMatchObject({
      status: httpStatus.NOT_FOUND,
      message: errors.NOT_FOUND,
    });
    expect(mockRepositories.organization.update).not.toHaveBeenCalled();
  });
});

function stubDeletableOrganization(): void {
  mockRepositories.organization.findById.mockResolvedValueOnce(baseOrganization);
  mockRepositories.organization.listForUser.mockResolvedValueOnce([
    baseOrganizationWithRole,
    otherOrganization,
  ]);
  mockRepositories.organizationMember.deleteByOrganization.mockResolvedValueOnce(undefined);
  mockRepositories.organization.softDelete.mockResolvedValueOnce(undefined);
  mockRepositories.user.findById.mockResolvedValueOnce({ ...baseUser, lastOrganizationId: "t_2" });
}

describe("OrganizationService.softDelete", () => {
  it("soft-deletes the organization and its members and reassigns last organization when it was current", async () => {
    mockRepositories.organization.findById.mockResolvedValueOnce(baseOrganization);
    mockRepositories.organization.listForUser.mockResolvedValueOnce([
      baseOrganizationWithRole,
      otherOrganization,
    ]);
    mockRepositories.organizationMember.deleteByOrganization.mockResolvedValueOnce(undefined);
    mockRepositories.organization.softDelete.mockResolvedValueOnce(undefined);
    mockRepositories.user.findById.mockResolvedValueOnce(baseUser);
    mockRepositories.user.updateLastOrganization.mockResolvedValueOnce(baseUser);

    await makeOrganizationService().softDelete("t_1", "u_1");

    expect(mockRunSequential).toHaveBeenCalledTimes(1);
    expect(mockRepositories.organizationMember.deleteByOrganization).toHaveBeenCalledWith(
      "t_1",
      mockTx,
    );
    expect(mockRepositories.organization.softDelete).toHaveBeenCalledWith("t_1", mockTx);
    expect(mockRepositories.user.updateLastOrganization).toHaveBeenCalledWith("u_1", "t_2", mockTx);
  });

  it("throws 409 CONFLICT and deletes nothing when it is the user's only organization", async () => {
    mockRepositories.organization.findById.mockResolvedValueOnce(baseOrganization);
    mockRepositories.organization.listForUser.mockResolvedValueOnce([baseOrganizationWithRole]);

    await expect(makeOrganizationService().softDelete("t_1", "u_1")).rejects.toMatchObject({
      status: httpStatus.CONFLICT,
      message: errors.CONFLICT,
    });
    expect(mockRepositories.organization.softDelete).not.toHaveBeenCalled();
    expect(paddle.cancelSubscriptionImmediately).not.toHaveBeenCalled();
  });

  it("leaves last organization untouched when the deleted organization was not the user's last", async () => {
    mockRepositories.organization.findById.mockResolvedValueOnce(baseOrganization);
    mockRepositories.organization.listForUser.mockResolvedValueOnce([
      baseOrganizationWithRole,
      otherOrganization,
    ]);
    mockRepositories.organizationMember.deleteByOrganization.mockResolvedValueOnce(undefined);
    mockRepositories.organization.softDelete.mockResolvedValueOnce(undefined);
    mockRepositories.user.findById.mockResolvedValueOnce({
      ...baseUser,
      lastOrganizationId: "t_2",
    });

    await makeOrganizationService().softDelete("t_1", "u_1");

    expect(mockRepositories.organization.softDelete).toHaveBeenCalledWith("t_1", mockTx);
    expect(mockRepositories.user.updateLastOrganization).not.toHaveBeenCalled();
  });

  it("keeps the organization deleted and reports a membership cleanup failure", async () => {
    stubDeletableOrganization();
    const err = new Error("membership cleanup failed");
    mockRepositories.organizationMember.deleteByOrganization.mockReset().mockRejectedValueOnce(err);

    await expect(makeOrganizationService().softDelete("t_1", "u_1")).resolves.toBeUndefined();

    expect(mockReportError).toHaveBeenCalledWith(err, {
      extra: { op: "organization-membership-delete", organizationId: "t_1" },
    });
  });

  it("keeps the organization deleted and reports a logo that could not be cleared", async () => {
    stubDeletableOrganization();
    const err = new Error("logo cleanup failed");
    organizationLogo.remove.mockRejectedValueOnce(err);

    await expect(makeOrganizationService().softDelete("t_1", "u_1")).resolves.toBeUndefined();

    expect(mockReportError).toHaveBeenCalledWith(err, {
      extra: { op: "organization-logo-remove", organizationId: "t_1" },
    });
  });

  it("throws 404 NOT_FOUND when the organization does not exist", async () => {
    mockRepositories.organization.findById.mockResolvedValueOnce(null);

    await expect(makeOrganizationService().softDelete("t_missing", "u_1")).rejects.toMatchObject({
      status: httpStatus.NOT_FOUND,
      message: errors.NOT_FOUND,
    });
    expect(mockRepositories.organization.softDelete).not.toHaveBeenCalled();
  });

  it("leaves Paddle alone when the organization has no subscription", async () => {
    stubDeletableOrganization();

    await makeOrganizationService().softDelete("t_1", "u_1");

    expect(paddle.cancelSubscriptionImmediately).not.toHaveBeenCalled();
    expect(mockRepositories.organizationSubscription.update).not.toHaveBeenCalled();
  });

  it("cancels the Paddle subscription immediately and marks the row canceled", async () => {
    stubDeletableOrganization();
    mockRepositories.organizationSubscription.findByOrganizationId.mockResolvedValue(
      baseSubscription,
    );

    await makeOrganizationService().softDelete("t_1", "u_1");

    expect(mockRepositories.organizationSubscription.findByOrganizationId).toHaveBeenCalledWith(
      "t_1",
      mockTx,
    );
    expect(paddle.cancelSubscriptionImmediately).toHaveBeenCalledWith("sub_1");
    expect(mockRepositories.organizationSubscription.update).toHaveBeenCalledWith("ts_1", {
      status: "canceled",
      pendingCancel: false,
      pendingEffectiveAt: null,
    });
  });

  it("cancels only after the deletion has committed", async () => {
    stubDeletableOrganization();
    mockRepositories.organizationSubscription.findByOrganizationId.mockResolvedValue(
      baseSubscription,
    );

    await makeOrganizationService().softDelete("t_1", "u_1");

    const softDeleteOrder =
      mockRepositories.organization.softDelete.mock.invocationCallOrder[0] ?? 0;
    const cancelOrder =
      paddle.cancelSubscriptionImmediately.mock.invocationCallOrder[0] ?? Number.POSITIVE_INFINITY;

    expect(softDeleteOrder).toBeLessThan(cancelOrder);
  });

  it("skips a subscription Paddle has already canceled", async () => {
    stubDeletableOrganization();
    mockRepositories.organizationSubscription.findByOrganizationId.mockResolvedValue({
      ...baseSubscription,
      status: "canceled",
    });

    await makeOrganizationService().softDelete("t_1", "u_1");

    expect(paddle.cancelSubscriptionImmediately).not.toHaveBeenCalled();
  });

  it("keeps the organization deleted and reports to error tracking when Paddle refuses the cancel", async () => {
    stubDeletableOrganization();
    mockRepositories.organizationSubscription.findByOrganizationId.mockResolvedValue(
      baseSubscription,
    );
    paddle.cancelSubscriptionImmediately.mockRejectedValueOnce(new Error("paddle down"));

    await expect(makeOrganizationService().softDelete("t_1", "u_1")).resolves.toBeUndefined();

    expect(mockRepositories.organization.softDelete).toHaveBeenCalledWith("t_1", mockTx);
    expect(mockRepositories.organizationSubscription.update).not.toHaveBeenCalled();
    expect(mockReportError).toHaveBeenCalledWith(expect.any(Error), {
      extra: {
        phase: "organization_delete_subscription_cancel",
        organizationId: "t_1",
        paddleSubscriptionId: "sub_1",
      },
    });
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PaddleWebhookServiceDeps } from "../../../src/services/paddle-webhook.service.js";
import type { TeamPlanBillingDeps } from "../../../src/services/team-plan-billing.service.js";
import type { TeamRosterServiceDeps } from "../../../src/services/team-roster.service.js";
import type { ApplyTeamSubscriptionInput } from "../../../src/services/team-subscription-sync.service.js";

const { captured, mockEmailService, mockPaddleProvider, mockSync } = vi.hoisted(() => ({
  captured: {
    billing: undefined as TeamPlanBillingDeps | undefined,
    webhook: undefined as PaddleWebhookServiceDeps | undefined,
    roster: undefined as TeamRosterServiceDeps | undefined,
  },
  mockEmailService: {
    sendTeamInvite: vi.fn<(params: unknown) => Promise<void>>(),
    sendPlanDowngradeDropped: vi.fn<(params: unknown) => Promise<void>>(),
  },
  mockPaddleProvider: {
    verifyAndParseWebhook:
      vi.fn<(rawBody: string, secret: string, signature: string) => Promise<unknown>>(),
  },
  mockSync: {
    apply: vi.fn<(input: unknown) => Promise<void>>(),
    applyCancellation: vi.fn<(input: unknown) => Promise<void>>(),
  },
}));

vi.mock("../../../src/lib/payments/paddle-provider.js", () => ({
  paddleProvider: mockPaddleProvider,
}));

vi.mock("../../../src/services/email.service.js", () => ({ emailService: mockEmailService }));

vi.mock("../../../src/services/team-subscription-sync.service.js", () => ({
  TeamSubscriptionSyncService: class {
    public apply = mockSync.apply;
    public applyCancellation = mockSync.applyCancellation;
  },
}));

vi.mock("../../../src/services/team-plan-billing.service.js", () => ({
  TeamPlanBillingService: class {
    public constructor(deps: TeamPlanBillingDeps) {
      captured.billing = deps;
    }
  },
}));

vi.mock("../../../src/services/paddle-webhook.service.js", () => ({
  PaddleWebhookService: class {
    public constructor(deps: PaddleWebhookServiceDeps) {
      captured.webhook = deps;
    }
  },
}));

vi.mock("../../../src/services/team-roster.service.js", () => ({
  TeamRosterService: class {
    public constructor(deps: TeamRosterServiceDeps) {
      captured.roster = deps;
    }
  },
}));

await import("../../../src/services/index.js");

function depsOf<T>(deps: T | undefined, service: string): T {
  if (deps === undefined) {
    throw new Error(`${service} was not constructed`);
  }

  return deps;
}

const subscriptionInput: ApplyTeamSubscriptionInput = {
  paddleEventId: "evt_1",
  occurredAt: new Date("2026-08-01T00:00:00.000Z"),
  paddleSubscriptionId: "sub_1",
  customerId: "ctm_1",
  teamId: "t_1",
  status: "canceled",
  priceId: "pri_team",
  currentPeriodStart: null,
  currentPeriodEnd: null,
  cancelEffectiveAt: null,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("teamPlanBillingService wiring", () => {
  it("ends a due cancellation through the subscription sync's cancellation path", async () => {
    await depsOf(captured.billing, "TeamPlanBillingService").cancelTeamSubscription(
      subscriptionInput,
    );

    expect(mockSync.applyCancellation).toHaveBeenCalledExactlyOnceWith(subscriptionInput);
  });

  it("sends a dropped downgrade's notice through the email service", async () => {
    const params = {
      toEmail: "owner@example.com",
      teamName: "Alpha",
      teamSlug: "alpha",
      plan: "team" as const,
      currentPlan: "business" as const,
      effectiveAt: new Date("2026-08-01T00:00:00.000Z"),
    };

    await depsOf(captured.billing, "TeamPlanBillingService").sendDowngradeDroppedEmail(params);

    expect(mockEmailService.sendPlanDowngradeDropped).toHaveBeenCalledExactlyOnceWith(params);
  });
});

describe("paddleWebhookService wiring", () => {
  it("verifies signatures through the Paddle provider", async () => {
    const event = { eventId: "evt_1", eventType: "subscription.created" };
    mockPaddleProvider.verifyAndParseWebhook.mockResolvedValueOnce(event);

    await expect(
      depsOf(captured.webhook, "PaddleWebhookService").verifyWebhook("{}", "secret", "ts=1;h1=x"),
    ).resolves.toBe(event);
    expect(mockPaddleProvider.verifyAndParseWebhook).toHaveBeenCalledExactlyOnceWith(
      "{}",
      "secret",
      "ts=1;h1=x",
    );
  });

  it("applies and cancels subscriptions through the subscription sync", async () => {
    const deps = depsOf(captured.webhook, "PaddleWebhookService");

    await deps.applyTeamSubscription(subscriptionInput);
    await deps.cancelTeamSubscription(subscriptionInput);

    expect(mockSync.apply).toHaveBeenCalledExactlyOnceWith(subscriptionInput);
    expect(mockSync.applyCancellation).toHaveBeenCalledExactlyOnceWith(subscriptionInput);
  });
});

describe("teamRosterService wiring", () => {
  it("sends invite emails through the email service", async () => {
    const params = {
      toEmail: "invitee@example.com",
      token: "tok_1",
      teamName: "Alpha",
      inviterName: "Olivia",
      role: "member" as const,
    };

    await depsOf(captured.roster, "TeamRosterService").sendInviteEmail(params);

    expect(mockEmailService.sendTeamInvite).toHaveBeenCalledExactlyOnceWith(params);
  });
});

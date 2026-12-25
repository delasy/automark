import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OrganizationPlanBillingDeps } from "../../../src/services/organization-plan-billing.service.js";
import type { OrganizationRosterServiceDeps } from "../../../src/services/organization-roster.service.js";
import type { ApplyOrganizationSubscriptionInput } from "../../../src/services/organization-subscription-sync.service.js";
import type { PaddleWebhookServiceDeps } from "../../../src/services/paddle-webhook.service.js";

const { captured, mockEmailService, mockPaddleProvider, mockSync } = vi.hoisted(() => ({
  captured: {
    billing: undefined as OrganizationPlanBillingDeps | undefined,
    webhook: undefined as PaddleWebhookServiceDeps | undefined,
    roster: undefined as OrganizationRosterServiceDeps | undefined,
  },
  mockEmailService: {
    sendOrganizationInvite: vi.fn<(params: unknown) => Promise<void>>(),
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

vi.mock("../../../src/services/organization-subscription-sync.service.js", () => ({
  OrganizationSubscriptionSyncService: class {
    public apply = mockSync.apply;
    public applyCancellation = mockSync.applyCancellation;
  },
}));

vi.mock("../../../src/services/organization-plan-billing.service.js", () => ({
  OrganizationPlanBillingService: class {
    public constructor(deps: OrganizationPlanBillingDeps) {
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

vi.mock("../../../src/services/organization-roster.service.js", () => ({
  OrganizationRosterService: class {
    public constructor(deps: OrganizationRosterServiceDeps) {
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

const subscriptionInput: ApplyOrganizationSubscriptionInput = {
  paddleEventId: "evt_1",
  occurredAt: new Date("2026-08-01T00:00:00.000Z"),
  paddleSubscriptionId: "sub_1",
  customerId: "ctm_1",
  organizationId: "t_1",
  status: "canceled",
  priceId: "pri_organization",
  currentPeriodStart: null,
  currentPeriodEnd: null,
  cancelEffectiveAt: null,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("organizationPlanBillingService wiring", () => {
  it("ends a due cancellation through the subscription sync's cancellation path", async () => {
    await depsOf(captured.billing, "OrganizationPlanBillingService").cancelOrganizationSubscription(
      subscriptionInput,
    );

    expect(mockSync.applyCancellation).toHaveBeenCalledExactlyOnceWith(subscriptionInput);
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

    await deps.applyOrganizationSubscription(subscriptionInput);
    await deps.cancelOrganizationSubscription(subscriptionInput);

    expect(mockSync.apply).toHaveBeenCalledExactlyOnceWith(subscriptionInput);
    expect(mockSync.applyCancellation).toHaveBeenCalledExactlyOnceWith(subscriptionInput);
  });
});

describe("organizationRosterService wiring", () => {
  it("sends invite emails through the email service", async () => {
    const params = {
      toEmail: "invitee@example.com",
      token: "tok_1",
      organizationName: "Alpha",
      inviterName: "Olivia",
      role: "member" as const,
    };

    await depsOf(captured.roster, "OrganizationRosterService").sendInviteEmail(params);

    expect(mockEmailService.sendOrganizationInvite).toHaveBeenCalledExactlyOnceWith(params);
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  PaddleVerifiedEvent,
  PaddleWebhookServiceDeps,
} from "../../../src/services/paddle-webhook.service.js";
import { resetCloudflareFakes } from "../../helpers/cloudflare-workers.js";

const WEBHOOK_SECRET = "pdl_ntfset_unit_test_secret";
const TEAM_ID = "22222222-2222-4222-8222-222222222222";
const CUSTOMER_ID = "ctm_buyer";

const { mockEnv, mockReportError } = vi.hoisted(() => ({
  mockEnv: { PADDLE_WEBHOOK_SECRET: undefined as string | undefined },
  mockReportError: vi.fn(),
}));

vi.mock("../../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../src/lib/error-reporting.js")>()),
  reportError: mockReportError,
}));
vi.mock("../../../src/env.js", () => ({ env: mockEnv }));

const { PaddleWebhookService } = await import("../../../src/services/paddle-webhook.service.js");

type VerifyWebhook = PaddleWebhookServiceDeps["verifyWebhook"];

function makeService() {
  const verifyWebhook = vi.fn<VerifyWebhook>();
  const applyTeamSubscription = vi.fn<PaddleWebhookServiceDeps["applyTeamSubscription"]>(
    async () => {},
  );
  const cancelTeamSubscription = vi.fn<PaddleWebhookServiceDeps["cancelTeamSubscription"]>(
    async () => {},
  );
  const service = new PaddleWebhookService({
    verifyWebhook,
    applyTeamSubscription,
    cancelTeamSubscription,
  });
  return { service, verifyWebhook, applyTeamSubscription, cancelTeamSubscription };
}

function event(eventType: string, data: object): PaddleVerifiedEvent {
  return {
    eventId: "evt_1",
    eventType,
    occurredAt: "2026-06-20T00:00:00.000Z",
    data,
  };
}

function transactionData() {
  return { id: "txn_1", customData: { kind: "team_plan", teamId: TEAM_ID } };
}

function subscriptionData(overrides: Record<string, unknown> = {}) {
  return {
    id: "sub_1",
    customerId: CUSTOMER_ID,
    status: "active",
    customData: { kind: "team_plan", teamId: TEAM_ID },
    items: [{ quantity: 1, price: { id: "pri_team" } }],
    currentBillingPeriod: {
      startsAt: "2026-07-01T00:00:00.000000Z",
      endsAt: "2026-08-01T00:00:00.000000Z",
    },
    scheduledChange: null,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  resetCloudflareFakes();
  mockEnv.PADDLE_WEBHOOK_SECRET = WEBHOOK_SECRET;
});

describe("PaddleWebhookService.verify", () => {
  it("verifies the signature and returns the parsed event", async () => {
    const { service, verifyWebhook } = makeService();
    verifyWebhook.mockResolvedValueOnce(event("transaction.completed", transactionData()));

    const result = await service.verify("{raw}", "ts=1;h1=good");

    expect(result?.eventType).toBe("transaction.completed");
    expect(verifyWebhook).toHaveBeenCalledWith("{raw}", WEBHOOK_SECRET, "ts=1;h1=good");
  });

  it("returns null without verifying when the webhook secret is unset", async () => {
    mockEnv.PADDLE_WEBHOOK_SECRET = undefined;
    const { service, verifyWebhook } = makeService();

    expect(await service.verify("{raw}", "ts=1;h1=good")).toBeNull();
    expect(verifyWebhook).not.toHaveBeenCalled();
  });

  it("returns null without verifying when the signature header is missing", async () => {
    const { service, verifyWebhook } = makeService();

    expect(await service.verify("{raw}", undefined)).toBeNull();
    expect(verifyWebhook).not.toHaveBeenCalled();
  });

  it("surfaces an invalid-signature throw from the SDK as null, not a thrown error", async () => {
    const { service, verifyWebhook } = makeService();
    verifyWebhook.mockRejectedValueOnce(new Error("signature verification failed"));

    await expect(service.verify("{raw}", "ts=1;h1=bad")).resolves.toBeNull();
  });
});

describe("PaddleWebhookService.dispatch", () => {
  it("ignores event types it does not handle, including completed transactions", async () => {
    const { service, applyTeamSubscription, cancelTeamSubscription } = makeService();

    await service.dispatch(event("transaction.completed", transactionData()));

    expect(applyTeamSubscription).not.toHaveBeenCalled();
    expect(cancelTeamSubscription).not.toHaveBeenCalled();
    expect(mockReportError).not.toHaveBeenCalled();
  });
});

describe("PaddleWebhookService.dispatch subscription lifecycle", () => {
  it("syncs a created subscription with the plan facts read off the snapshot", async () => {
    const { service, applyTeamSubscription } = makeService();

    await service.dispatch(event("subscription.created", subscriptionData()));

    expect(applyTeamSubscription).toHaveBeenCalledWith({
      paddleEventId: "evt_1",
      occurredAt: new Date("2026-06-20T00:00:00.000Z"),
      paddleSubscriptionId: "sub_1",
      customerId: CUSTOMER_ID,
      teamId: TEAM_ID,
      priceId: "pri_team",
      status: "active",
      currentPeriodStart: new Date("2026-07-01T00:00:00.000Z"),
      currentPeriodEnd: new Date("2026-08-01T00:00:00.000Z"),
      cancelEffectiveAt: null,
    });
  });

  it.each([
    "subscription.activated",
    "subscription.past_due",
    "subscription.paused",
    "subscription.resumed",
    "subscription.trialing",
    "subscription.updated",
  ])("syncs %s through the same reconciling path", async (eventType) => {
    const { service, applyTeamSubscription } = makeService();

    await service.dispatch(
      event(
        eventType,
        subscriptionData({ items: [{ quantity: 1, price: { id: "pri_business" } }] }),
      ),
    );

    expect(applyTeamSubscription).toHaveBeenCalledWith(
      expect.objectContaining({ priceId: "pri_business" }),
    );
  });

  it("keeps a past_due subscription on its plan, mapping Paddle's dunning status through", async () => {
    const { service, applyTeamSubscription } = makeService();

    await service.dispatch(event("subscription.updated", subscriptionData({ status: "past_due" })));

    expect(applyTeamSubscription).toHaveBeenCalledWith(
      expect.objectContaining({ status: "past_due" }),
    );
  });

  it("preserves Paddle's paused status so the team becomes restricted", async () => {
    const { service, applyTeamSubscription } = makeService();

    await service.dispatch(event("subscription.updated", subscriptionData({ status: "paused" })));

    expect(applyTeamSubscription).toHaveBeenCalledWith(
      expect.objectContaining({ status: "paused" }),
    );
  });

  it("reports a Paddle scheduled cancel as the pending cancellation date", async () => {
    const { service, applyTeamSubscription } = makeService();

    await service.dispatch(
      event(
        "subscription.updated",
        subscriptionData({
          scheduledChange: { action: "cancel", effectiveAt: "2026-08-01T00:00:00.000000Z" },
        }),
      ),
    );

    expect(applyTeamSubscription).toHaveBeenCalledWith(
      expect.objectContaining({ cancelEffectiveAt: new Date("2026-08-01T00:00:00.000Z") }),
    );
  });

  it("reports no pending cancellation for a scheduled change that is not a cancel", async () => {
    const { service, applyTeamSubscription } = makeService();

    await service.dispatch(
      event(
        "subscription.updated",
        subscriptionData({
          scheduledChange: { action: "pause", effectiveAt: "2026-08-01T00:00:00.000000Z" },
        }),
      ),
    );

    expect(applyTeamSubscription).toHaveBeenCalledWith(
      expect.objectContaining({ cancelEffectiveAt: null }),
    );
  });

  it("reports no price when the subscription snapshot carries no items", async () => {
    const { service, applyTeamSubscription } = makeService();

    await service.dispatch(event("subscription.updated", subscriptionData({ items: [] })));

    expect(applyTeamSubscription).toHaveBeenCalledWith(expect.objectContaining({ priceId: null }));
  });

  it("reports no price when the item carries no price", async () => {
    const { service, applyTeamSubscription } = makeService();

    await service.dispatch(
      event("subscription.updated", subscriptionData({ items: [{ quantity: 1, price: null }] })),
    );

    expect(applyTeamSubscription).toHaveBeenCalledWith(expect.objectContaining({ priceId: null }));
  });

  it("syncs an item that carries no quantity, since every plan is one item at quantity 1", async () => {
    const { service, applyTeamSubscription } = makeService();

    await service.dispatch(
      event("subscription.updated", subscriptionData({ items: [{ price: { id: "pri_team" } }] })),
    );

    expect(applyTeamSubscription).toHaveBeenCalledWith(
      expect.objectContaining({ priceId: "pri_team" }),
    );
    expect(applyTeamSubscription.mock.lastCall?.[0]).not.toHaveProperty("seats");
  });

  it("reports no billing period when the subscription snapshot omits it", async () => {
    const { service, applyTeamSubscription } = makeService();

    await service.dispatch(
      event("subscription.updated", subscriptionData({ currentBillingPeriod: null })),
    );

    expect(applyTeamSubscription).toHaveBeenCalledWith(
      expect.objectContaining({ currentPeriodStart: null, currentPeriodEnd: null }),
    );
  });

  it("cancels the team's plan from a canceled subscription", async () => {
    const { service, applyTeamSubscription, cancelTeamSubscription } = makeService();

    await service.dispatch(
      event("subscription.canceled", subscriptionData({ status: "canceled" })),
    );

    expect(applyTeamSubscription).not.toHaveBeenCalled();
    expect(cancelTeamSubscription).toHaveBeenCalledWith(
      expect.objectContaining({ paddleSubscriptionId: "sub_1", status: "canceled" }),
    );
  });

  it("ignores a subscription that is not a team plan", async () => {
    const { service, applyTeamSubscription } = makeService();

    await service.dispatch(
      event(
        "subscription.created",
        subscriptionData({
          customData: { kind: "something_else", teamId: TEAM_ID },
        }),
      ),
    );

    expect(applyTeamSubscription).not.toHaveBeenCalled();
  });

  it("ignores a subscription carrying no custom data", async () => {
    const { service, applyTeamSubscription } = makeService();

    await service.dispatch(event("subscription.created", subscriptionData({ customData: null })));

    expect(applyTeamSubscription).not.toHaveBeenCalled();
  });

  it("ignores a subscription payload that does not parse", async () => {
    const { service, applyTeamSubscription } = makeService();

    await service.dispatch(event("subscription.updated", subscriptionData({ status: "expired" })));

    expect(applyTeamSubscription).not.toHaveBeenCalled();
  });

  it("ignores an event whose occurredAt is not a usable timestamp", async () => {
    const { service, applyTeamSubscription } = makeService();

    await service.dispatch({
      eventId: "evt_1",
      eventType: "subscription.updated",
      occurredAt: "not-a-date",
      data: subscriptionData(),
    });

    expect(applyTeamSubscription).not.toHaveBeenCalled();
  });

  it("ignores a cancellation payload that does not parse", async () => {
    const { service, cancelTeamSubscription } = makeService();

    await service.dispatch(event("subscription.canceled", { id: "sub_1" }));

    expect(cancelTeamSubscription).not.toHaveBeenCalled();
  });

  it("reports to error tracking and rethrows so Paddle retries a failed subscription sync", async () => {
    const { service, applyTeamSubscription } = makeService();
    applyTeamSubscription.mockRejectedValueOnce(new Error("db down"));

    await expect(
      service.dispatch(event("subscription.created", subscriptionData())),
    ).rejects.toThrow("db down");

    expect(mockReportError.mock.calls[0]?.[1]).toMatchObject({
      extra: expect.objectContaining({
        phase: "paddle_webhook_dispatch",
        eventType: "subscription.created",
      }),
    });
  });
});

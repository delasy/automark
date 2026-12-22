import { createHmac, randomUUID } from "node:crypto";
import { env } from "../../src/env.js";

const PADDLE_EVENT_TIME = "2026-07-01T00:00:00.000000Z";

interface PaddleBillingPeriod {
  startsAt: string;
  endsAt: string;
}

interface PaddleScheduledChange {
  action: string;
  effectiveAt: string;
}

interface PaddleSubscriptionEventInput {
  eventType: string;
  occurredAt: string;
  eventId?: string;
  subscriptionId: string;
  customerId: string;
  status: string;
  priceId: string;
  quantity?: number;
  customData: unknown;
  currentBillingPeriod: PaddleBillingPeriod;
  scheduledChange: PaddleScheduledChange | null;
}

interface PaddleTransactionEventInput {
  eventType: string;
  occurredAt: string;
  status: string;
  customerId: string | null;
  customData: unknown;
}

interface PaddleSignatureOptions {
  secret?: string;
  timestamp?: number;
}

function wireEvent(eventType: string, occurredAt: string, eventId: string, data: object): string {
  return JSON.stringify({
    event_id: eventId,
    notification_id: `ntf-${randomUUID()}`,
    event_type: eventType,
    occurred_at: occurredAt,
    data,
  });
}

export function paddleSubscriptionEventBody(input: PaddleSubscriptionEventInput): string {
  const period = input.currentBillingPeriod;
  const scheduled = input.scheduledChange;

  return wireEvent(input.eventType, input.occurredAt, input.eventId ?? `evt-${randomUUID()}`, {
    id: input.subscriptionId,
    status: input.status,
    transaction_id: null,
    customer_id: input.customerId,
    address_id: "add_paddle_webhook",
    business_id: null,
    currency_code: "USD",
    created_at: PADDLE_EVENT_TIME,
    updated_at: input.occurredAt,
    started_at: PADDLE_EVENT_TIME,
    first_billed_at: null,
    next_billed_at: period.endsAt,
    paused_at: null,
    canceled_at: input.status === "canceled" ? input.occurredAt : null,
    discount: null,
    collection_mode: "automatic",
    billing_details: null,
    current_billing_period: { starts_at: period.startsAt, ends_at: period.endsAt },
    billing_cycle: { interval: "month", frequency: 1 },
    scheduled_change:
      scheduled === null
        ? null
        : { action: scheduled.action, effective_at: scheduled.effectiveAt, resume_at: null },
    items: [
      {
        status: "active",
        quantity: input.quantity ?? 1,
        recurring: true,
        created_at: PADDLE_EVENT_TIME,
        updated_at: input.occurredAt,
        previously_billed_at: null,
        next_billed_at: null,
        trial_dates: null,
        price: {
          id: input.priceId,
          product_id: "pro_paddle_webhook",
          description: "Plan",
          type: "standard",
          name: "Plan",
          billing_cycle: { interval: "month", frequency: 1 },
          trial_period: null,
          tax_mode: "account_setting",
          unit_price: { amount: "9900", currency_code: "USD" },
          unit_price_overrides: [],
          quantity: { minimum: 1, maximum: 1 },
          status: "active",
          custom_data: null,
          import_meta: null,
        },
        product: null,
      },
    ],
    custom_data: input.customData,
    import_meta: null,
  });
}

export function paddleTransactionEventBody(input: PaddleTransactionEventInput): string {
  return wireEvent(input.eventType, input.occurredAt, `evt-${randomUUID()}`, {
    id: `txn-${randomUUID()}`,
    status: input.status,
    customer_id: input.customerId,
    address_id: null,
    business_id: null,
    custom_data: input.customData,
    currency_code: "USD",
    origin: "api",
    subscription_id: null,
    invoice_id: null,
    invoice_number: null,
    collection_mode: "automatic",
    discount_id: null,
    billing_details: null,
    billing_period: null,
    items: [],
    details: null,
    payments: [],
    checkout: null,
    created_at: input.occurredAt,
    updated_at: input.occurredAt,
    billed_at: null,
    revised_at: null,
  });
}

function configuredWebhookSecret(): string {
  const secret = env.PADDLE_WEBHOOK_SECRET;

  if (secret === undefined) {
    throw new Error("PADDLE_WEBHOOK_SECRET must be set to sign Paddle webhooks in tests");
  }

  return secret;
}

export function paddleSignature(rawBody: string, options: PaddleSignatureOptions = {}): string {
  const secret = options.secret ?? configuredWebhookSecret();
  const timestamp = options.timestamp ?? Math.floor(Date.now() / 1000);
  const h1 = createHmac("sha256", secret).update(`${timestamp}:${rawBody}`).digest("hex");

  return `ts=${timestamp};h1=${h1}`;
}

export function signedPaddleDelivery(rawBody: string): RequestInit {
  return {
    method: "POST",
    body: rawBody,
    headers: {
      "content-type": "application/json",
      "paddle-signature": paddleSignature(rawBody),
    },
  };
}

import type { TeamSubscriptionStatus } from "@automark/db";
import * as z from "zod";
import { env } from "../env.js";
import { reportError } from "../lib/error-reporting.js";
import type { ApplyTeamSubscriptionInput } from "./team-subscription-sync.service.js";

export interface PaddleVerifiedEvent {
  eventId: string;
  eventType: string;
  occurredAt: string;
  data: object;
}

export interface PaddleWebhookServiceDeps {
  verifyWebhook: (
    rawBody: string,
    secret: string,
    signature: string,
  ) => Promise<PaddleVerifiedEvent>;
  applyTeamSubscription: (input: ApplyTeamSubscriptionInput) => Promise<void>;
  cancelTeamSubscription: (input: ApplyTeamSubscriptionInput) => Promise<void>;
}

const TeamPlanCustomDataSchema = z.object({
  kind: z.literal("team_plan"),
  teamId: z.uuid(),
});

const PaddleTimestampSchema = z.coerce.date();

const PaddleSubscriptionStatusSchema = z.enum([
  "active",
  "canceled",
  "past_due",
  "paused",
  "trialing",
]);

type PaddleSubscriptionStatus = z.infer<typeof PaddleSubscriptionStatusSchema>;

const TEAM_SUBSCRIPTION_STATUSES: Readonly<
  Record<PaddleSubscriptionStatus, TeamSubscriptionStatus>
> = {
  active: "active",
  trialing: "trialing",
  past_due: "past_due",
  paused: "paused",
  canceled: "canceled",
};

const SubscriptionDataSchema = z.object({
  id: z.string().min(1),
  customerId: z.string().min(1),
  status: PaddleSubscriptionStatusSchema,
  items: z.array(
    z.object({
      price: z.object({ id: z.string().min(1) }).nullish(),
    }),
  ),
  currentBillingPeriod: z
    .object({ startsAt: PaddleTimestampSchema, endsAt: PaddleTimestampSchema })
    .nullish(),
  scheduledChange: z.object({ action: z.string(), effectiveAt: PaddleTimestampSchema }).nullish(),
  customData: z.unknown(),
});

const CANCEL_SCHEDULED_CHANGE = "cancel";

function toTeamSubscriptionInput(event: PaddleVerifiedEvent): ApplyTeamSubscriptionInput | null {
  const parsed = SubscriptionDataSchema.safeParse(event.data);
  const occurredAt = PaddleTimestampSchema.safeParse(event.occurredAt);

  if (!parsed.success || !occurredAt.success) {
    return null;
  }

  const customData = TeamPlanCustomDataSchema.safeParse(parsed.data.customData);

  if (!customData.success) {
    return null;
  }

  const [item] = parsed.data.items;
  const period = parsed.data.currentBillingPeriod ?? null;
  const scheduled = parsed.data.scheduledChange ?? null;

  return {
    paddleEventId: event.eventId,
    occurredAt: occurredAt.data,
    paddleSubscriptionId: parsed.data.id,
    customerId: parsed.data.customerId,
    teamId: customData.data.teamId,
    priceId: item?.price?.id ?? null,
    status: TEAM_SUBSCRIPTION_STATUSES[parsed.data.status],
    currentPeriodStart: period === null ? null : period.startsAt,
    currentPeriodEnd: period === null ? null : period.endsAt,
    cancelEffectiveAt:
      scheduled === null || scheduled.action !== CANCEL_SCHEDULED_CHANGE
        ? null
        : scheduled.effectiveAt,
  };
}

export class PaddleWebhookService {
  public constructor(private readonly deps: PaddleWebhookServiceDeps) {}

  public isConfigured(): boolean {
    return env.PADDLE_WEBHOOK_SECRET !== undefined;
  }

  public async verify(
    rawBody: string,
    signature: string | undefined,
  ): Promise<PaddleVerifiedEvent | null> {
    const secret = env.PADDLE_WEBHOOK_SECRET;

    if (secret === undefined || signature === undefined) {
      return null;
    }

    try {
      return await this.deps.verifyWebhook(rawBody, secret, signature);
    } catch {
      return null;
    }
  }

  public async dispatch(event: PaddleVerifiedEvent): Promise<void> {
    try {
      switch (event.eventType) {
        case "subscription.created":
        case "subscription.activated":
        case "subscription.past_due":
        case "subscription.paused":
        case "subscription.resumed":
        case "subscription.trialing":
        case "subscription.updated":
          await this.handleSubscriptionSynced(event);
          break;
        case "subscription.canceled":
          await this.handleSubscriptionCanceled(event);
          break;
        default:
          break;
      }
    } catch (err) {
      reportError(err, {
        extra: { phase: "paddle_webhook_dispatch", eventType: event.eventType },
      });

      throw err;
    }
  }

  private async handleSubscriptionSynced(event: PaddleVerifiedEvent): Promise<void> {
    const input = toTeamSubscriptionInput(event);

    if (input === null) {
      return;
    }

    await this.deps.applyTeamSubscription(input);
  }

  private async handleSubscriptionCanceled(event: PaddleVerifiedEvent): Promise<void> {
    const input = toTeamSubscriptionInput(event);

    if (input === null) {
      return;
    }

    await this.deps.cancelTeamSubscription(input);
  }
}

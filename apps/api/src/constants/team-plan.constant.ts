import type { TeamSubscriptionUpdate } from "@automark/db";
import { time } from "@automark/shared/constants";

const PENDING_CHANGE_INTERVAL_MS = time.FIVE_MINUTES;

const PENDING_CHANGE_LOOKAHEAD_MS = time.ONE_HOUR;

const CLEARED_PENDING = {
  pendingPlan: null,
  pendingBillingInterval: null,
  pendingCancel: false,
  pendingEffectiveAt: null,
} as const satisfies TeamSubscriptionUpdate;

const ORPHAN_CLAIM_TTL_MS = time.ONE_WEEK * 4;

const ORPHAN_MANUAL_REFUND_AFTER_MS = time.ONE_DAY * 2;

export const teamPlan = {
  CLEARED_PENDING,
  ORPHAN_CLAIM_TTL_MS,
  ORPHAN_MANUAL_REFUND_AFTER_MS,
  PENDING_CHANGE_INTERVAL_MS,
  PENDING_CHANGE_JOB_ID: "team-plan-pending-change-recurring",
  PENDING_CHANGE_LOOKAHEAD_MS,
  PRICE_CATALOG_TTL_MS: time.FIVE_MINUTES,
} as const;

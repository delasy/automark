import type { OrganizationSubscriptionUpdate } from "@huglead/db";
import { time } from "@huglead/shared/constants";

const CLEARED_PENDING = {
  pendingCancel: false,
  pendingEffectiveAt: null,
} as const satisfies OrganizationSubscriptionUpdate;

const ORPHAN_CLAIM_TTL_MS = time.ONE_WEEK * 4;

const ORPHAN_MANUAL_REFUND_AFTER_MS = time.ONE_DAY * 2;

export const organizationPlan = {
  CLEARED_PENDING,
  ORPHAN_CLAIM_TTL_MS,
  ORPHAN_MANUAL_REFUND_AFTER_MS,
  PRICE_CATALOG_TTL_MS: time.FIVE_MINUTES,
} as const;

import { accessibleSubscriptionStatuses } from "@huglead/storage-values";
import { Prisma } from "@prisma/client";

export const payingTeam = {
  deletedAt: null,
  subscription: { status: { in: [...accessibleSubscriptionStatuses] } },
} satisfies Prisma.TeamWhereInput;

// One rule in two forms: the Prisma filter, and the same condition for raw SQL that reads "product_query" as pq.
export const liveSubscriber = {
  droppedAt: null,
  product: { status: { not: "paused" } },
  team: payingTeam,
} satisfies Prisma.ProductQueryWhereInput;

export const liveSubscriberSql = Prisma.sql`(
  pq."droppedAt" IS NULL
  AND EXISTS (
    SELECT 1 FROM "product" p WHERE p."id" = pq."productId" AND p."status" <> 'paused'
  )
  AND EXISTS (
    SELECT 1 FROM "team" t
    JOIN "team_subscription" ts ON ts."teamId" = t."id"
    WHERE t."id" = pq."teamId" AND t."deletedAt" IS NULL
      AND ts."status" IN (${Prisma.join(accessibleSubscriptionStatuses)})
  )
)`;

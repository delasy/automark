import { accessibleSubscriptionStatuses } from "@huglead/storage-values";
import { Prisma } from "@prisma/client";

export const payingOrganization = {
  deletedAt: null,
  subscription: { status: { in: [...accessibleSubscriptionStatuses] } },
} satisfies Prisma.OrganizationWhereInput;

export const liveSubscriber = {
  droppedAt: null,
  product: { status: { not: "paused" } },
  organization: payingOrganization,
} satisfies Prisma.ProductQueryWhereInput;

export const liveSubscriberSql = Prisma.sql`(
  pq."droppedAt" IS NULL
  AND EXISTS (
    SELECT 1 FROM "product" p WHERE p."id" = pq."productId" AND p."status" <> 'paused'
  )
  AND EXISTS (
    SELECT 1 FROM "organization" o
    JOIN "organization_subscription" os ON os."organizationId" = o."id"
    WHERE o."id" = pq."organizationId" AND o."deletedAt" IS NULL
      AND os."status" IN (${Prisma.join(accessibleSubscriptionStatuses)})
  )
)`;

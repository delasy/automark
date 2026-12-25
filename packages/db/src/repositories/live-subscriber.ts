import { accessibleSubscriptionStatuses } from "@huglead/storage-values";
import { Prisma } from "@prisma/client";

export const payingOrganization = {
  deletedAt: null,
  subscription: { status: { in: [...accessibleSubscriptionStatuses] } },
} satisfies Prisma.OrganizationWhereInput;

export function liveSubscriber(previewEndsAfter: Date) {
  return {
    droppedAt: null,
    product: { status: { not: "paused" } },
    OR: [
      { organization: payingOrganization },
      {
        organization: { deletedAt: null, subscription: { is: null } },
        product: { previewEndsAt: { gt: previewEndsAfter } },
      },
    ],
  } satisfies Prisma.ProductQueryWhereInput;
}

export const paysSql = Prisma.sql`EXISTS (
  SELECT 1 FROM "organization_subscription" os
  WHERE os."organizationId" = o."id"
    AND os."status" IN (${Prisma.join(accessibleSubscriptionStatuses)})
)`;

export const neverPaidSql = Prisma.sql`NOT EXISTS (
  SELECT 1 FROM "organization_subscription" os WHERE os."organizationId" = o."id"
)`;

export function hasOpenPreviewSql(previewEndsAfter: Date): Prisma.Sql {
  return Prisma.sql`(${neverPaidSql} AND p."previewEndsAt" > ${previewEndsAfter})`;
}

function subscriberSql(hasAccess: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`(
    pq."droppedAt" IS NULL
    AND EXISTS (
      SELECT 1 FROM "product" p
      JOIN "organization" o ON o."id" = pq."organizationId" AND o."deletedAt" IS NULL
      WHERE p."id" = pq."productId" AND p."status" <> 'paused' AND ${hasAccess}
    )
  )`;
}

export const payingSubscriberSql = subscriberSql(paysSql);

export function liveSubscriberSql(previewEndsAfter: Date): Prisma.Sql {
  return subscriberSql(Prisma.sql`(${paysSql} OR ${hasOpenPreviewSql(previewEndsAfter)})`);
}

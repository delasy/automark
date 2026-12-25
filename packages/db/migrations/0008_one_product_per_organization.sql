-- Hand-written: an organization holds one product. Every product after an organization's first moves,
-- with its rows, to a new organization that takes the product's id as its own, so the product's id
-- alone says where a row belongs. The new organization has the same members and no subscription.
INSERT INTO "organization" ("id", "name", "slug", "createdAt", "updatedAt", "deletedAt")
WITH RECURSIVE
  "ranked" AS (
    SELECT "id", "organizationId", trim("name") AS "name", row_number() OVER (
      PARTITION BY "organizationId" ORDER BY julianday("createdAt"), "id"
    ) AS "position"
    FROM "product"
  ),
  "spelled" ("id", "rest", "slug") AS (
    SELECT "id", lower("name"), '' FROM "ranked" WHERE "position" > 1
    UNION ALL
    SELECT "id", substr("rest", 2), "slug" || CASE
      WHEN substr("rest", 1, 1) GLOB '[a-z0-9]' THEN substr("rest", 1, 1)
      WHEN "slug" = '' OR "slug" LIKE '%-' THEN ''
      ELSE '-'
    END
    FROM "spelled" WHERE "rest" <> ''
  ),
  "wanted" AS (
    SELECT "id", rtrim(substr("slug", 1, 48), '-') AS "slug" FROM "spelled" WHERE "rest" = ''
  ),
  "free" AS (
    SELECT min("id") AS "id", "slug" FROM "wanted"
    WHERE length("slug") >= 3
      AND "slug" NOT IN (SELECT "slug" FROM "organization" WHERE "deletedAt" IS NULL)
      AND "slug" NOT IN (
        'about', 'account', 'admin', 'api', 'app', 'blog', 'changelog', 'connect', 'contact',
        'contact-sales', 'dashboard', 'docs', 'enterprise', 'features', 'feedback', 'forgot-password',
        'help', 'invite', 'join', 'learn', 'legal', 'login', 'login-link-sent', 'logout',
        'magic-link', 'new', 'notifications', 'oauth', 'onboarding', 'org', 'organization',
        'organizations', 'orgs', 'pricing', 'privacy', 'project', 'projects', 'public', 'refunds',
        'reset-password', 'roadmap', 'rx', 'security', 'settings', 'signin', 'signup', 'status',
        'support', 'team', 'teams', 'terms', 'test', 'unsubscribe', 'verification', 'www'
      )
    GROUP BY "slug"
  )
SELECT
  "ranked"."id",
  CASE
    WHEN length("ranked"."name") BETWEEN 4 AND 80
      AND "ranked"."name" NOT GLOB '*[^A-Za-z0-9À-ɏ &''()+,_-]*'
      AND "ranked"."name" NOT LIKE '%xn--%'
    THEN "ranked"."name"
    ELSE 'My organization'
  END,
  coalesce("free"."slug", 'org-' || lower(hex(randomblob(4)))),
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP,
  "source"."deletedAt"
FROM "ranked"
JOIN "organization" "source" ON "source"."id" = "ranked"."organizationId"
LEFT JOIN "free" ON "free"."id" = "ranked"."id"
WHERE "ranked"."position" > 1;

-- The trigger makes the creator of an inserted organization its owner. The members are copied with
-- the roles they have instead, so the creator is only filled in now.
INSERT INTO "organization_member" ("id", "organizationId", "userId", "role", "createdAt")
SELECT lower(hex(randomblob(16))), "product"."id", "member"."userId", "member"."role",
  "member"."createdAt"
FROM "product"
JOIN "organization" ON "organization"."id" = "product"."id"
JOIN "organization_member" "member" ON "member"."organizationId" = "product"."organizationId";

UPDATE "organization" SET "createdByUserId" = (
  SELECT "source"."createdByUserId" FROM "product"
  JOIN "organization" "source" ON "source"."id" = "product"."organizationId"
  WHERE "product"."id" = "organization"."id"
)
WHERE "id" IN (SELECT "id" FROM "product");

UPDATE "product" SET "organizationId" = "id"
WHERE "id" IN (SELECT "id" FROM "organization");
UPDATE "product_query" SET "organizationId" = "productId"
WHERE "productId" IN (SELECT "id" FROM "organization");
UPDATE "signal_grade" SET "organizationId" = "productId"
WHERE "productId" IN (SELECT "id" FROM "organization");
UPDATE "lead" SET "organizationId" = "productId"
WHERE "productId" IN (SELECT "id" FROM "organization");
UPDATE "message_template" SET "organizationId" = "productId"
WHERE "productId" IN (SELECT "id" FROM "organization");
UPDATE "lead_event" SET "organizationId" = (
  SELECT "productId" FROM "lead" WHERE "lead"."id" = "lead_event"."leadId"
)
WHERE "leadId" IN (
  SELECT "id" FROM "lead" WHERE "productId" IN (SELECT "id" FROM "organization")
);

-- DropIndex
DROP INDEX "product_organizationId_idx";

-- CreateIndex
CREATE UNIQUE INDEX "product_organizationId_key" ON "product"("organizationId");

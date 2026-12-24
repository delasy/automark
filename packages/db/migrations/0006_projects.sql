-- Hand-written: Prisma rebuilds a table to make a column nullable, and D1 runs DROP TABLE as a
-- DELETE that cascades into the child rows. "url" is replaced in place instead.
ALTER TABLE "product" ADD COLUMN "nullableUrl" TEXT;
UPDATE "product" SET "nullableUrl" = "url";
ALTER TABLE "product" DROP COLUMN "url";
ALTER TABLE "product" RENAME COLUMN "nullableUrl" TO "url";

-- AlterTable
ALTER TABLE "product" ADD COLUMN "slug" TEXT;
ALTER TABLE "product" ADD COLUMN "logoKey" TEXT;
ALTER TABLE "product" ADD COLUMN "industry" TEXT;
ALTER TABLE "product" ADD COLUMN "keyFeatures" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "product" ADD COLUMN "socialProof" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "product" ADD COLUMN "campaignGoal" TEXT;
ALTER TABLE "product" ADD COLUMN "tone" TEXT;
ALTER TABLE "product" ADD COLUMN "targetTitles" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "product" ADD COLUMN "targetIndustries" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "product" ADD COLUMN "targetLocations" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "product" ADD COLUMN "targetCompanyTypes" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "product" ADD COLUMN "targetCompanySizes" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "product" ADD COLUMN "keywords" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "product" ADD COLUMN "keywordSuggestions" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "product" ADD COLUMN "trackedEvents" JSONB;
ALTER TABLE "product" ADD COLUMN "ownAccounts" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "product" ADD COLUMN "messageMode" TEXT NOT NULL DEFAULT 'ai';
ALTER TABLE "product" ADD COLUMN "onboardingStep" TEXT;
ALTER TABLE "product" ADD COLUMN "previewEndsAt" DATETIME;

-- AlterTable
ALTER TABLE "user" ADD COLUMN "lastProductId" TEXT REFERENCES "product" ("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "team" ADD COLUMN "previewUsedAt" DATETIME;

-- AlterTable
ALTER TABLE "product_query" ADD COLUMN "origin" TEXT NOT NULL DEFAULT 'planned';

-- AlterTable
ALTER TABLE "lead" ADD COLUMN "rejectionCode" TEXT;
ALTER TABLE "lead" ADD COLUMN "targetMismatch" TEXT;

-- AlterTable
ALTER TABLE "message_template" ADD COLUMN "fixedText" TEXT;

-- CreateTable
CREATE TABLE "company" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "domain" TEXT,
    "linkedinUrl" TEXT,
    "name" TEXT,
    "industry" TEXT,
    "type" TEXT,
    "size" TEXT,
    "location" TEXT,
    "country" TEXT,
    "description" TEXT,
    "logoUrl" TEXT,
    "enrichedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- AlterTable
ALTER TABLE "person" ADD COLUMN "companyId" TEXT REFERENCES "company" ("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill: every search that is not for a phrase watches a competitor.
UPDATE "product_query" SET "origin" = 'competitor'
WHERE "queryId" IN (SELECT "id" FROM "signal_query" WHERE json_extract("spec", '$.type') <> 'phrase');

-- Backfill: the name in lowercase, with a hyphen for every run of other characters, cut at 48.
-- A slug that is too short or reserved becomes "project-" and the start of the id. The oldest
-- product keeps a slug that several would get, and the others add the start of their id.
WITH RECURSIVE "scan" ("id", "rest", "slug") AS (
  SELECT "id", lower("name"), '' FROM "product"
  UNION ALL
  SELECT "id", substr("rest", 2),
    CASE
      WHEN substr("rest", 1, 1) GLOB '[a-z0-9]' THEN "slug" || substr("rest", 1, 1)
      WHEN "slug" = '' OR "slug" GLOB '*-' THEN "slug"
      ELSE "slug" || '-'
    END
  FROM "scan" WHERE "rest" <> '' AND length("slug") < 48
),
"base" ("id", "slug") AS (
  SELECT "id", rtrim("slug", '-') FROM "scan" WHERE "rest" = '' OR length("slug") = 48
),
"usable" ("id", "slug") AS (
  SELECT "id",
    CASE
      WHEN length("slug") < 3 OR "slug" IN (
        'about', 'account', 'admin', 'api', 'app', 'blog', 'changelog', 'connect', 'contact',
        'contact-sales', 'dashboard', 'docs', 'enterprise', 'features', 'feedback',
        'forgot-password', 'help', 'invite', 'join', 'learn', 'legal', 'login', 'login-link-sent',
        'logout', 'magic-link', 'new', 'notifications', 'oauth', 'onboarding', 'pricing',
        'privacy', 'project', 'projects', 'public', 'refunds', 'reset-password', 'roadmap', 'rx',
        'security', 'settings', 'signin', 'signup', 'status', 'support', 'team', 'teams', 'terms',
        'test', 'unsubscribe', 'verification', 'www'
      )
      THEN 'project-' || substr("id", 1, 8)
      ELSE "slug"
    END
  FROM "base"
),
"ranked" ("id", "slug", "position") AS (
  SELECT "usable"."id", "usable"."slug",
    row_number() OVER (PARTITION BY "usable"."slug" ORDER BY "product"."createdAt", "product"."id")
  FROM "usable" JOIN "product" ON "product"."id" = "usable"."id"
)
UPDATE "product" SET "slug" = (
  SELECT CASE
    WHEN "position" = 1 THEN "ranked"."slug"
    ELSE rtrim(substr("ranked"."slug", 1, 39), '-') || '-' || substr("product"."id", 1, 8)
  END
  FROM "ranked" WHERE "ranked"."id" = "product"."id"
);

-- CreateIndex
CREATE UNIQUE INDEX "product_slug_key" ON "product"("slug");

-- CreateIndex
CREATE INDEX "user_lastProductId_idx" ON "user"("lastProductId");

-- CreateIndex
CREATE UNIQUE INDEX "company_domain_key" ON "company"("domain");

-- CreateIndex
CREATE INDEX "company_linkedinUrl_idx" ON "company"("linkedinUrl");

-- CreateIndex
CREATE INDEX "person_companyId_idx" ON "person"("companyId");

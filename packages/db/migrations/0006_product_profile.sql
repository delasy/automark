-- Hand-written: Prisma rebuilds a table to make a column nullable, and D1 runs DROP TABLE as a
-- DELETE that cascades into the child rows. "url" is replaced in place instead.
ALTER TABLE "product" ADD COLUMN "nullableUrl" TEXT;
UPDATE "product" SET "nullableUrl" = "url";
ALTER TABLE "product" DROP COLUMN "url";
ALTER TABLE "product" RENAME COLUMN "nullableUrl" TO "url";

-- AlterTable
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
ALTER TABLE "team" ADD COLUMN "logoKey" TEXT;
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

-- CreateIndex
CREATE UNIQUE INDEX "company_domain_key" ON "company"("domain");

-- CreateIndex
CREATE INDEX "company_linkedinUrl_idx" ON "company"("linkedinUrl");

-- CreateIndex
CREATE INDEX "person_companyId_idx" ON "person"("companyId");

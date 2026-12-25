-- Hand-written: Prisma would rebuild these tables, and D1 runs DROP TABLE as a DELETE that cascades
-- into the child rows. RENAME moves no rows and rewrites every foreign key that points at the table.
DROP TRIGGER "team_owner_membership";

-- RenameTable
ALTER TABLE "team" RENAME TO "organization";
ALTER TABLE "team_invite" RENAME TO "organization_invite";
ALTER TABLE "team_member" RENAME TO "organization_member";
ALTER TABLE "team_subscription" RENAME TO "organization_subscription";

-- RenameColumn
ALTER TABLE "billing_address" RENAME COLUMN "teamId" TO "organizationId";
ALTER TABLE "lead" RENAME COLUMN "teamId" TO "organizationId";
ALTER TABLE "lead_event" RENAME COLUMN "teamId" TO "organizationId";
ALTER TABLE "message_template" RENAME COLUMN "teamId" TO "organizationId";
ALTER TABLE "organization_invite" RENAME COLUMN "teamId" TO "organizationId";
ALTER TABLE "organization_member" RENAME COLUMN "teamId" TO "organizationId";
ALTER TABLE "organization_subscription" RENAME COLUMN "teamId" TO "organizationId";
ALTER TABLE "paddle_address" RENAME COLUMN "teamId" TO "organizationId";
ALTER TABLE "product" RENAME COLUMN "teamId" TO "organizationId";
ALTER TABLE "product_query" RENAME COLUMN "teamId" TO "organizationId";
ALTER TABLE "signal_grade" RENAME COLUMN "teamId" TO "organizationId";
ALTER TABLE "user" RENAME COLUMN "lastTeamId" TO "lastOrganizationId";

-- Backfill: the plan is stored under its new name.
UPDATE "organization" SET "onboardingPlan" = 'organization' WHERE "onboardingPlan" = 'team';
UPDATE "organization_subscription" SET "plan" = 'organization' WHERE "plan" = 'team';
UPDATE "organization_subscription" SET "pendingPlan" = 'organization' WHERE "pendingPlan" = 'team';

-- RenameIndex: SQLite cannot rename an index, so each one is dropped and created again.
DROP INDEX "billing_address_teamId_key";
CREATE UNIQUE INDEX "billing_address_organizationId_key" ON "billing_address"("organizationId");
DROP INDEX "lead_teamId_status_topScore_idx";
CREATE INDEX "lead_organizationId_status_topScore_idx" ON "lead"("organizationId", "status", "topScore");
DROP INDEX "lead_teamId_createdAt_idx";
CREATE INDEX "lead_organizationId_createdAt_idx" ON "lead"("organizationId", "createdAt");
DROP INDEX "lead_event_teamId_createdAt_idx";
CREATE INDEX "lead_event_organizationId_createdAt_idx" ON "lead_event"("organizationId", "createdAt");
DROP INDEX "message_template_teamId_idx";
CREATE INDEX "message_template_organizationId_idx" ON "message_template"("organizationId");
DROP INDEX "team_deletedAt_idx";
CREATE INDEX "organization_deletedAt_idx" ON "organization"("deletedAt");
DROP INDEX "team_slug_active_key";
CREATE UNIQUE INDEX "organization_slug_active_key" ON "organization"("slug") WHERE "deletedAt" IS NULL;
DROP INDEX "team_invite_token_key";
CREATE UNIQUE INDEX "organization_invite_token_key" ON "organization_invite"("token");
DROP INDEX "team_invite_email_pending_idx";
CREATE INDEX "organization_invite_email_pending_idx" ON "organization_invite"("email") WHERE "acceptedAt" IS NULL;
DROP INDEX "team_invite_teamId_idx";
CREATE INDEX "organization_invite_organizationId_idx" ON "organization_invite"("organizationId");
DROP INDEX "team_invite_invitedById_idx";
CREATE INDEX "organization_invite_invitedById_idx" ON "organization_invite"("invitedById");
DROP INDEX "team_invite_team_email_pending_key";
CREATE UNIQUE INDEX "organization_invite_organization_email_pending_key" ON "organization_invite"("organizationId", "email") WHERE "acceptedAt" IS NULL;
DROP INDEX "team_member_userId_idx";
CREATE INDEX "organization_member_userId_idx" ON "organization_member"("userId");
DROP INDEX "team_member_teamId_userId_key";
CREATE UNIQUE INDEX "organization_member_organizationId_userId_key" ON "organization_member"("organizationId", "userId");
DROP INDEX "team_subscription_teamId_key";
CREATE UNIQUE INDEX "organization_subscription_organizationId_key" ON "organization_subscription"("organizationId");
DROP INDEX "team_subscription_paddleSubscriptionId_key";
CREATE UNIQUE INDEX "organization_subscription_paddleSubscriptionId_key" ON "organization_subscription"("paddleSubscriptionId");
DROP INDEX "team_subscription_pendingEffectiveAt_idx";
CREATE INDEX "organization_subscription_pendingEffectiveAt_idx" ON "organization_subscription"("pendingEffectiveAt");
DROP INDEX "paddle_address_teamId_idx";
CREATE INDEX "paddle_address_organizationId_idx" ON "paddle_address"("organizationId");
DROP INDEX "paddle_address_userId_teamId_key";
CREATE UNIQUE INDEX "paddle_address_userId_organizationId_key" ON "paddle_address"("userId", "organizationId");
DROP INDEX "product_teamId_idx";
CREATE INDEX "product_organizationId_idx" ON "product"("organizationId");
DROP INDEX "product_query_teamId_idx";
CREATE INDEX "product_query_organizationId_idx" ON "product_query"("organizationId");
DROP INDEX "signal_grade_teamId_idx";
CREATE INDEX "signal_grade_organizationId_idx" ON "signal_grade"("organizationId");
DROP INDEX "user_lastTeamId_idx";
CREATE INDEX "user_lastOrganizationId_idx" ON "user"("lastOrganizationId");

-- Hand-written: Prisma cannot model a trigger. An organization inserted with "createdByUserId" gets
-- that user as its owner in the same statement, so the two never split.
CREATE TRIGGER "organization_owner_membership"
AFTER INSERT ON "organization"
FOR EACH ROW
WHEN NEW."createdByUserId" IS NOT NULL
BEGIN
  INSERT INTO "organization_member" ("id", "organizationId", "userId", "role", "createdAt")
  VALUES (
    lower(hex(randomblob(16))), NEW."id", NEW."createdByUserId", 'owner', CURRENT_TIMESTAMP
  );
END;

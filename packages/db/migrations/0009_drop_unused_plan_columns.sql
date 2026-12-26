-- AlterTable
ALTER TABLE "organization" DROP COLUMN "onboardingPlan";
ALTER TABLE "organization" DROP COLUMN "onboardingBillingInterval";

-- AlterTable
ALTER TABLE "organization_subscription" DROP COLUMN "pendingPlan";
ALTER TABLE "organization_subscription" DROP COLUMN "pendingBillingInterval";

-- AlterTable
ALTER TABLE "user" DROP COLUMN "trialUsedAt";

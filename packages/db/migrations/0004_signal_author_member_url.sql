-- AlterTable
ALTER TABLE "signal" ADD COLUMN "authorMemberUrl" TEXT;

-- CreateIndex
CREATE INDEX "signal_authorMemberUrl_idx" ON "signal"("authorMemberUrl");

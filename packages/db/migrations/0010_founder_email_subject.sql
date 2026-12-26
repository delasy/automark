-- AlterTable
ALTER TABLE "message_template" ADD COLUMN "fixedSubject" TEXT;

-- AlterTable
ALTER TABLE "lead" DROP COLUMN "targetMismatch";

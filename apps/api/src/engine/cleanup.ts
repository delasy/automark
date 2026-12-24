import { repositories } from "@huglead/db";
import { engineConstants } from "./constants.js";

const { cleanupBatchesPerRun, cleanupBatchSize, lowGradeRetentionMs } = engineConstants;

export async function deleteOldSignals(now: Date = new Date()): Promise<void> {
  const before = new Date(now.getTime() - lowGradeRetentionMs);
  let batchesLeft = cleanupBatchesPerRun;

  for (const repository of [repositories.signal, repositories.signalGrade]) {
    let deleted: number = cleanupBatchSize;

    while (deleted === cleanupBatchSize && batchesLeft > 0) {
      deleted = await repository.deleteWithoutLead(before, cleanupBatchSize);
      batchesLeft -= 1;
    }
  }
}

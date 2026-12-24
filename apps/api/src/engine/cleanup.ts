import { repositories } from "@huglead/db";
import { engineConstants } from "./constants.js";
import { profileHash, removePerson } from "./person.js";

const {
  cleanupBatchesPerRun,
  cleanupBatchSize,
  lowGradeRetentionMs,
  removalSweepMs,
  removalSweepPageSize,
} = engineConstants;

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

export async function finishRemovals(now: Date = new Date()): Promise<void> {
  const removed = await repositories.removedPerson.listHashesSince(
    new Date(now.getTime() - removalSweepMs),
  );

  if (removed.size === 0) {
    return;
  }

  let after: string | undefined = "https://";

  while (after !== undefined) {
    const urls: string[] = await repositories.person.listStoredProfileUrls(
      after,
      removalSweepPageSize,
    );

    for (const url of urls.filter((stored) => removed.has(profileHash(stored)))) {
      await removePerson(url);
    }

    after = urls[removalSweepPageSize - 1];
  }
}

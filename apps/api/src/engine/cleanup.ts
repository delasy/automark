import { repositories } from "@huglead/db";
import { engineConstants } from "./constants.js";
import { profileHash, removePerson } from "./person.js";

const {
  cleanupBatchesPerRun,
  cleanupBatchSize,
  lowGradeRetentionMs,
  personRefreshMs,
  removalSweepMs,
  removalSweepPageSize,
} = engineConstants;

export async function deleteOldSignals(now: Date = new Date()): Promise<void> {
  const findingsBefore = new Date(now.getTime() - lowGradeRetentionMs);
  const peopleBefore = new Date(now.getTime() - personRefreshMs);
  let batchesLeft = cleanupBatchesPerRun;

  for (const [repository, before] of [
    [repositories.signal, findingsBefore],
    [repositories.signalGrade, findingsBefore],
    [repositories.person, peopleBefore],
  ] as const) {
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

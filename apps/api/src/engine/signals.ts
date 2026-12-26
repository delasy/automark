import { type PendingGrade, repositories, type SignalQuery, type SignalSource } from "@huglead/db";
import { chunksOf } from "./chunks.js";
import { engineConstants } from "./constants.js";
import { enqueueAll, MAX_MESSAGES_PER_BATCH } from "./enqueue.js";
import { type EngineMessageOf, MAX_SIGNALS_PER_GRADE } from "./messages.js";
import { authorProfileUrlOf, removedAuthorsOf } from "./person.js";
import { searchingPreviewEndsAfter } from "./preview/constants.js";
import type { NewSignal } from "./sources/adapter.js";
import { cleanUntrustedField, cleanUntrustedText } from "./untrusted-text.js";
import { parseWebUrl } from "./web-url.js";

interface UnqueuedGrades {
  now: Date;
  productId?: string;
  queryId: string;
}

interface GradeStoredSignalsInput extends UnqueuedGrades {
  productId: string;
}

interface GradeJob {
  gradeIds: string[];
  message: EngineMessageOf<"signals.grade">;
}

const UNQUEUED_PAGE_SIZE = MAX_MESSAGES_PER_BATCH * MAX_SIGNALS_PER_GRADE;

export function oldestPostedAt(now: Date): Date {
  return new Date(now.getTime() - engineConstants.signalMaxAgeMs);
}

function webUrlOrNull(value: string | null): string | null {
  return value === null ? null : (parseWebUrl(value)?.href ?? null);
}

function toStorable(signal: NewSignal, source: SignalSource, postedAfter: Date): NewSignal | null {
  const url = webUrlOrNull(signal.url);

  if (url === null || !(signal.postedAt >= postedAfter)) {
    return null;
  }

  const authorName = cleanUntrustedField(signal.authorName);
  const authorHandle = cleanUntrustedField(signal.authorHandle);
  const authorProfileUrl = authorProfileUrlOf({
    authorHandle,
    authorProfileUrl: signal.authorProfileUrl,
    source,
  });

  if (authorName !== null && authorProfileUrl === null) {
    return null;
  }

  return {
    ...signal,
    url,
    parentUrl: webUrlOrNull(signal.parentUrl),
    text: cleanUntrustedText(signal.text, engineConstants.signalTextMaxLength),
    authorName,
    authorHandle,
    authorHeadline: cleanUntrustedField(signal.authorHeadline),
    authorProfileUrl,
    companyName: cleanUntrustedField(signal.companyName),
    companyDomain: cleanUntrustedField(signal.companyDomain),
  };
}

function toGradeJobs(grades: readonly PendingGrade[]): GradeJob[] {
  return [...Map.groupBy(grades, ({ productId }) => productId)].flatMap(([productId, pending]) =>
    chunksOf(pending, MAX_SIGNALS_PER_GRADE).map((chunk) => ({
      gradeIds: chunk.map(({ id }) => id),
      message: {
        type: "signals.grade",
        productId,
        signalIds: chunk.map(({ signalId }) => signalId),
      },
    })),
  );
}

async function sendUnqueuedGrades({ now, productId, queryId }: UnqueuedGrades): Promise<void> {
  let grades: PendingGrade[];

  do {
    grades = await repositories.signalGrade.listUnqueued({
      limit: UNQUEUED_PAGE_SIZE,
      productId,
      queryId,
    });

    for (const jobs of chunksOf(toGradeJobs(grades), MAX_MESSAGES_PER_BATCH)) {
      await enqueueAll(jobs.map(({ message }) => message));
      await repositories.signalGrade.markQueued(
        jobs.flatMap(({ gradeIds }) => gradeIds),
        now,
      );
    }
  } while (grades.length === UNQUEUED_PAGE_SIZE);
}

async function sendGradesWithoutLead(now: Date, gradedBefore: Date): Promise<void> {
  const grades = await repositories.signalGrade.listWithoutLead({
    gradedAfter: new Date(now.getTime() - engineConstants.leadRetriedForMs),
    gradedBefore,
    limit: UNQUEUED_PAGE_SIZE,
    minScore: engineConstants.leadScoreThreshold,
  });

  await enqueueAll(toGradeJobs(grades).map(({ message }) => message));
}

export async function releaseOverdueGrades(now: Date = new Date()): Promise<void> {
  const overdueSince = new Date(now.getTime() - engineConstants.gradeOverdueAfterMs);

  await repositories.signalGrade.releaseOverdue(overdueSince);
  await sendGradesWithoutLead(now, overdueSince);
}

export async function storeSignals(
  query: SignalQuery,
  signals: readonly NewSignal[],
  now: Date,
): Promise<number> {
  const postedAfter = oldestPostedAt(now);
  const storable = signals
    .map((signal) => toStorable(signal, query.source, postedAfter))
    .filter((signal) => signal !== null);
  const authors = storable.map((signal) => ({ ...signal, source: query.source }));
  const removed = await removedAuthorsOf(authors);
  const { ids, inserted } = await repositories.signal.insertMissing(
    query.source,
    storable.filter(({ authorProfileUrl: url }) => url === null || !removed.has(url)),
  );

  await repositories.signal.deleteByAuthorProfileUrls([...(await removedAuthorsOf(authors))]);
  await repositories.signal.linkToQuery(query.id, ids, now);
  await repositories.signalGrade.createPending({
    now,
    postedAfter,
    previewEndsAfter: searchingPreviewEndsAfter(new Date()),
    queryId: query.id,
    signalIds: ids,
  });
  await sendUnqueuedGrades({ now, queryId: query.id });

  return inserted;
}

export async function gradeStoredSignals({
  now,
  productId,
  queryId,
}: GradeStoredSignalsInput): Promise<void> {
  await repositories.signalGrade.createPending({
    now,
    postedAfter: oldestPostedAt(now),
    previewEndsAfter: searchingPreviewEndsAfter(new Date()),
    productId,
    queryId,
  });
  await sendUnqueuedGrades({ now, productId, queryId });
}

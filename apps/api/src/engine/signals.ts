import { type PendingGrade, repositories, type SignalQuery } from "@huglead/db";
import { chunksOf } from "./chunks.js";
import { engineConstants } from "./constants.js";
import { enqueueAll, MAX_MESSAGES_PER_BATCH } from "./enqueue.js";
import { type EngineMessageOf, MAX_SIGNALS_PER_GRADE } from "./messages.js";
import { canonicalProfileUrl, profileHash } from "./person.js";
import type { NewSignal } from "./sources/adapter.js";
import { cleanUntrustedText } from "./untrusted-text.js";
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

const FIELD_MAX_LENGTH = 300;
const UNQUEUED_PAGE_SIZE = MAX_MESSAGES_PER_BATCH * MAX_SIGNALS_PER_GRADE;

function oldestPostedAt(now: Date): Date {
  return new Date(now.getTime() - engineConstants.signalMaxAgeMs);
}

function cleanField(value: string | null): string | null {
  return value === null ? null : cleanUntrustedText(value, FIELD_MAX_LENGTH) || null;
}

function webUrlOrNull(value: string | null): string | null {
  return value === null ? null : (parseWebUrl(value)?.href ?? null);
}

function toStorable(signal: NewSignal, postedAfter: Date): NewSignal | null {
  const url = webUrlOrNull(signal.url);

  if (url === null || !(signal.postedAt >= postedAfter)) {
    return null;
  }

  return {
    ...signal,
    url,
    parentUrl: webUrlOrNull(signal.parentUrl),
    text: cleanUntrustedText(signal.text, engineConstants.signalTextMaxLength),
    authorName: cleanField(signal.authorName),
    authorHandle: cleanField(signal.authorHandle),
    authorHeadline: cleanField(signal.authorHeadline),
    authorProfileUrl:
      signal.authorProfileUrl === null ? null : canonicalProfileUrl(signal.authorProfileUrl),
    companyName: cleanField(signal.companyName),
    companyDomain: cleanField(signal.companyDomain),
  };
}

async function removedAuthorsOf(signals: readonly NewSignal[]): Promise<Set<string>> {
  const authors = new Set(
    signals.map(({ authorProfileUrl }) => authorProfileUrl).filter((url) => url !== null),
  );
  const removed = await repositories.removedPerson.findExisting([...authors].map(profileHash));

  return new Set([...authors].filter((url) => removed.has(profileHash(url))));
}

async function deleteSignalsBy(authors: ReadonlySet<string>): Promise<void> {
  await Promise.all([...authors].map((url) => repositories.signal.deleteByAuthorProfileUrl(url)));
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

export async function storeSignals(
  query: SignalQuery,
  signals: readonly NewSignal[],
  now: Date,
): Promise<number> {
  const postedAfter = oldestPostedAt(now);
  const storable = signals
    .map((signal) => toStorable(signal, postedAfter))
    .filter((signal) => signal !== null);
  const removed = await removedAuthorsOf(storable);
  const { ids, inserted } = await repositories.signal.insertMissing(
    query.source,
    storable.filter(({ authorProfileUrl: url }) => url === null || !removed.has(url)),
  );

  // removePerson records the person before it deletes, so whoever was removed since the first
  // check is found here, and whoever is removed later has these rows deleted by removePerson.
  await deleteSignalsBy(await removedAuthorsOf(storable));
  await repositories.signal.linkToQuery(query.id, ids, now);
  await repositories.signalGrade.createPending({
    now,
    postedAfter,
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
    productId,
    queryId,
  });
  await sendUnqueuedGrades({ now, productId, queryId });
}

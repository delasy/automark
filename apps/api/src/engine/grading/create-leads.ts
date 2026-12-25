import { settledValue } from "@huglead/async-utils";
import {
  LeadEventType,
  LeadStatus,
  repositories,
  type ScoredGradeWithSignal,
  type Signal,
} from "@huglead/db";
import { engineConstants } from "../constants.js";
import { enqueueAll } from "../enqueue.js";
import { textTerms } from "../fingerprint.js";
import { authorProfileUrlOf, personKey, removedAuthorsOf, removePerson } from "../person.js";
import { isPost } from "./lead-score.js";

interface CreateLeadsInput {
  now: Date;
  productId: string;
  signalIds: readonly string[];
}

interface GradedLead {
  grade: ScoredGradeWithSignal;
  isNew: boolean;
  leadId: string;
}

const MIN_COPIED_TERMS = 20;

function textKeyOf({ source, text }: Pick<Signal, "text"> & { source: string }): string | null {
  const terms = textTerms(text);
  return terms.length < MIN_COPIED_TERMS ? null : `${source} ${terms.join(" ")}`;
}

function oldestFirst(left: ScoredGradeWithSignal, right: ScoredGradeWithSignal): number {
  return left.signal.postedAt.getTime() - right.signal.postedAt.getTime();
}

function firstLineOf(text: string): string {
  const [line = ""] = text.split("\n", 1);
  return line;
}

async function leadsByText(
  signals: readonly Signal[],
  productId: string,
): Promise<Map<string, string>> {
  const posts = signals.filter((signal) => isPost(signal) && textKeyOf(signal) !== null);
  const known = await repositories.signalGrade.listLeadTexts({
    firstLines: [...new Set(posts.map(({ text }) => firstLineOf(text)))],
    productId,
  });

  return new Map(
    known.toReversed().flatMap((stored) => {
      const key = textKeyOf(stored);
      return key === null ? [] : [[key, stored.leadId]];
    }),
  );
}

function isBy({ signal }: ScoredGradeWithSignal, authors: ReadonlySet<string>): boolean {
  const profileUrl = authorProfileUrlOf(signal);
  return profileUrl !== null && authors.has(profileUrl);
}

async function recordCreated({ grade, leadId }: GradedLead, now: Date): Promise<void> {
  const { productId, queryId, organizationId } = grade;

  await repositories.leadEvent.append({
    leadId,
    organizationId,
    type: LeadEventType.created,
  });

  if (queryId !== null) {
    await repositories.signalQuery.recordLead(queryId, now);
    await repositories.productQuery.recordGrades({ graded: 0, leads: 1, now, productId, queryId });
  }
}

async function upsertLead(grade: ScoredGradeWithSignal, now: Date): Promise<GradedLead> {
  const { productId, score, signal, organizationId } = grade;
  const { created, lead } = await repositories.lead.upsertForPerson({
    personKey: personKey(signal),
    productId,
    organizationId,
    topScore: score,
    topSignalId: signal.id,
  });
  const graded = { grade, isNew: lead.status === LeadStatus.new, leadId: lead.id };

  if (created) {
    await recordCreated(graded, now);
  }

  return graded;
}

async function upsertLeads(
  grades: readonly ScoredGradeWithSignal[],
  { now, productId }: Pick<CreateLeadsInput, "now" | "productId">,
): Promise<GradedLead[]> {
  const upserted: GradedLead[] = [];
  const written = await leadsByText(
    grades.map(({ signal }) => signal),
    productId,
  );

  for (const grade of grades.toSorted(oldestFirst)) {
    const key = isPost(grade.signal) ? textKeyOf(grade.signal) : null;
    const copied = key === null ? undefined : written.get(key);
    const graded =
      copied === undefined ? await upsertLead(grade, now) : { grade, isNew: false, leadId: copied };

    if (key !== null) {
      written.set(key, graded.leadId);
    }

    upserted.push(graded);
  }

  return upserted;
}

export async function createLeads({ now, productId, signalIds }: CreateLeadsInput): Promise<void> {
  const grades = await repositories.signalGrade.listUnlinked({
    minScore: engineConstants.leadScoreThreshold,
    productId,
    signalIds,
  });
  const signals = grades.map(({ signal }) => signal);
  const removedBefore = await removedAuthorsOf(signals);
  const [upserted] = await Promise.allSettled([
    upsertLeads(
      grades.filter((grade) => !isBy(grade, removedBefore)),
      { now, productId },
    ),
  ]);
  const removed = await removedAuthorsOf(signals);
  await Promise.all([...removed].map((url) => removePerson(url)));

  const byLead = Map.groupBy(
    settledValue(upserted).filter(({ grade }) => !isBy(grade, removed)),
    ({ leadId }) => leadId,
  );
  const toEnrich = [...byLead].filter(([, graded]) => graded.some(({ isNew }) => isNew));

  await enqueueAll(toEnrich.map(([leadId]) => ({ type: "lead.enrich", leadId })));
  await Promise.all(
    [...byLead].map(([leadId, graded]) =>
      repositories.signalGrade.linkToLead(
        graded.map(({ grade }) => grade.id),
        leadId,
      ),
    ),
  );
}

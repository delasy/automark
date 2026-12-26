import { settledValue } from "@huglead/async-utils";
import {
  LeadEventType,
  LeadStatus,
  type LeadText,
  repositories,
  type ScoredGradeWithSignal,
} from "@huglead/db";
import { engineConstants } from "../constants.js";
import { enqueueAll } from "../enqueue.js";
import { authorProfileUrlOf, personKey, removedAuthorsOf, removePerson } from "../person.js";
import { inTurnOf, leadsByPost, postKeyOf } from "./copied-posts.js";
import { knownPersonKey } from "./known-lead.js";

interface CreateLeadsInput {
  now: Date;
  productId: string;
  signalIds: readonly string[];
}

type MakeLeadsInput = Pick<CreateLeadsInput, "now" | "productId">;

interface GradedLead {
  grade: ScoredGradeWithSignal;
  isNew: boolean;
  leadId: string;
}

function oldestFirst(left: ScoredGradeWithSignal, right: ScoredGradeWithSignal): number {
  return left.signal.postedAt.getTime() - right.signal.postedAt.getTime();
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
    personKey: await knownPersonKey(productId, signal),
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

function hasPost(grades: readonly ScoredGradeWithSignal[]): boolean {
  return grades.some(({ signal }) => postKeyOf(signal) !== null);
}

async function upsertLeads(
  grades: readonly ScoredGradeWithSignal[],
  { now, productId }: MakeLeadsInput,
): Promise<GradedLead[]> {
  const upserted: GradedLead[] = [];
  const posted = hasPost(grades) ? await leadsByPost(productId, now) : new Map<string, LeadText>();

  for (const grade of grades.toSorted(oldestFirst)) {
    const { signal } = grade;
    const key = postKeyOf(signal);
    const known = key === null ? undefined : posted.get(key);
    const isCopy = known !== undefined && known.personKey !== personKey(signal);
    const graded = isCopy
      ? { grade, isNew: false, leadId: known.leadId }
      : await upsertLead(grade, now);

    if (key !== null && !isCopy) {
      const { kind, source, text } = signal;
      const { leadId } = graded;
      posted.set(key, { kind, leadId, personKey: personKey(signal), source, text });
    }

    upserted.push(graded);
  }

  return upserted;
}

async function makeLeads(
  wanted: readonly ScoredGradeWithSignal[],
  signals: ReadonlyArray<ScoredGradeWithSignal["signal"]>,
  input: MakeLeadsInput,
): Promise<void> {
  const [upserted] = await Promise.allSettled([upsertLeads(wanted, input)]);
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

export async function createLeads({ now, productId, signalIds }: CreateLeadsInput): Promise<void> {
  const grades = await repositories.signalGrade.listUnlinked({
    minScore: engineConstants.leadScoreThreshold,
    productId,
    signalIds,
  });
  const signals = grades.map(({ signal }) => signal);
  const removedBefore = await removedAuthorsOf(signals);
  const wanted = grades.filter((grade) => !isBy(grade, removedBefore));
  const make = async () => makeLeads(wanted, signals, { now, productId });

  await (hasPost(wanted) ? inTurnOf(productId, make) : make());
}

import { settledValue } from "@huglead/async-utils";
import {
  type Lead,
  LeadEventType,
  LeadStatus,
  repositories,
  type ScoredGradeWithSignal,
} from "@huglead/db";
import { engineConstants } from "../constants.js";
import { enqueueAll } from "../enqueue.js";
import { authorProfileUrlOf, personKey, removedAuthorsOf, removePerson } from "../person.js";

interface CreateLeadsInput {
  now: Date;
  productId: string;
  signalIds: readonly string[];
}

interface GradedLead {
  grade: ScoredGradeWithSignal;
  lead: Lead;
}

function isBy({ signal }: ScoredGradeWithSignal, authors: ReadonlySet<string>): boolean {
  const profileUrl = authorProfileUrlOf(signal);
  return profileUrl !== null && authors.has(profileUrl);
}

async function recordCreated({ grade, lead }: GradedLead, now: Date): Promise<void> {
  const { productId, queryId, organizationId } = grade;

  await repositories.leadEvent.append({
    leadId: lead.id,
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
  const graded = { grade, lead };

  if (created) {
    await recordCreated(graded, now);
  }

  return graded;
}

async function upsertLeads(
  grades: readonly ScoredGradeWithSignal[],
  now: Date,
): Promise<GradedLead[]> {
  const upserted: GradedLead[] = [];

  for (const grade of grades) {
    upserted.push(await upsertLead(grade, now));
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
      now,
    ),
  ]);
  const removed = await removedAuthorsOf(signals);
  await Promise.all([...removed].map((url) => removePerson(url)));

  const byLead = Map.groupBy(
    settledValue(upserted).filter(({ grade }) => !isBy(grade, removed)),
    ({ lead }) => lead.id,
  );
  const toEnrich = [...byLead].filter(([, graded]) =>
    graded.some(({ lead }) => lead.status === LeadStatus.new),
  );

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

import { repositories } from "@huglead/db";
import { httpStatus, time } from "@huglead/shared/constants";
import * as z from "zod";
import { reportError, reportMessage } from "../../lib/error-reporting.js";
import { JsonTextSchema } from "../../lib/json-text.js";
import { engineConstants } from "../constants.js";
import { isAccountConfirmed, noneIfOptedOut, type OwnQuery } from "../own-read.js";
import { canonicalProfileUrl } from "../person.js";
import type { OwnSpec } from "../profile/own-searches.js";
import { reservedTreg } from "../reserved-treg.js";
import { usageRecorder } from "../usage.js";
import { VendorError } from "../vendor-error.js";
import { COST_MICROS_PER_USD, type TregClient, tregClient } from "../vendors/treg.js";
import { OptionalTextSchema, usableItems } from "../vendors/vendor-answer.js";
import type { NewSignal, PollResult } from "./adapter.js";
import { describeEngagement, ownExternalId } from "./engagement.js";

type PageFollowersQuery = OwnQuery<OwnSpec<"own_page_followers">>;
type JobPoll = Pick<PollResult, "collectNext" | "cursor" | "signals">;

const API = "leadsforge.linkedin.company.followers";
const FREE_CALL_MAX_COST_USD = 0.001;
const MANAGERS = /manager/i;
const STAFF = /^(?:entry level|in training|senior)$/i;
const SENIORITY_GROUPS = 3;
const FINAL_STATUSES: ReadonlySet<string | undefined> = new Set([
  "completed",
  "failed",
  "no_results",
]);
const REFUSED_UNSENT: ReadonlySet<number | null> = new Set([
  httpStatus.BAD_REQUEST,
  httpStatus.UNAUTHORIZED,
  httpStatus.PAYMENT_REQUIRED,
  httpStatus.FORBIDDEN,
  httpStatus.UNPROCESSABLE_CONTENT,
  httpStatus.TOO_MANY_REQUESTS,
]);

const {
  everyMs,
  giveUpAfterMs,
  limit,
  longestCheckMs,
  maxCostMicros,
  monthlyMaxMicros,
  operation,
  shortestCheckMs,
} = engineConstants.ownAccounts.pageFollowers;

const ROW_COST_MICROS = Math.ceil(maxCostMicros / limit);

const DateSchema = z.iso.datetime().transform((value) => new Date(value));

const NO_JOB_YET = { job: null, lastStartedAt: null, round: 0 };

const JobStateSchema = JsonTextSchema.pipe(
  z.object({
    job: z
      .object({ id: z.string().min(1), reservation: z.string().min(1), startedAt: DateSchema })
      .nullable(),
    lastStartedAt: DateSchema.nullable(),
    round: z.int().nonnegative(),
  }),
).catch(NO_JOB_YET);

const DepartmentsSchema = z.object({ departments: z.array(z.string().min(1)) });
const LevelsSchema = z.object({ levels: z.array(z.string().min(1)) });
const StartedJobSchema = z.object({ jobID: z.string().min(1) });
const JobStatusSchema = z.object({
  status: z.string(),
  consumedCredits: z.int().nonnegative().nullable().catch(null),
});
const FollowerSchema = z.object({
  name: z.string().trim().min(1),
  profileUrl: z.httpUrl().transform(canonicalProfileUrl).pipe(z.string()),
  title: OptionalTextSchema,
  companyName: OptionalTextSchema,
  location: OptionalTextSchema,
});
const ResultsSchema = z.object({ results: usableItems(FollowerSchema) });

type JobState = z.infer<typeof JobStateSchema>;
type JobStatus = z.infer<typeof JobStatusSchema>;
type Follower = z.infer<typeof FollowerSchema>;

interface FollowerGroup {
  departments: string[];
  levels: string[];
}

function freeTreg(query: PageFollowersQuery): TregClient {
  return tregClient(query, usageRecorder({ productId: query.spec.productId, queryId: query.id }));
}

function seniorityGroup(level: string): number {
  if (MANAGERS.test(level)) {
    return 1;
  }

  return STAFF.test(level) ? 2 : 0;
}

async function readFilter<T>(
  query: PageFollowersQuery,
  filter: "departments" | "levels",
  schema: z.ZodType<T>,
): Promise<T | null> {
  return freeTreg(query).request({
    endpoint: `${API}.filters.${filter}`,
    method: "GET",
    params: {},
    maxCostUsd: FREE_CALL_MAX_COST_USD,
    item: 1,
    schema,
  });
}

async function levelsOf(query: PageFollowersQuery, round: number): Promise<string[]> {
  const answer = await readFilter(query, "levels", LevelsSchema);

  return (answer?.levels ?? []).filter(
    (level) => seniorityGroup(level) === round % SENIORITY_GROUPS,
  );
}

async function departmentsOf(query: PageFollowersQuery, round: number): Promise<string[]> {
  const cycle = Math.floor(round / SENIORITY_GROUPS);

  if (cycle === 0) {
    return [];
  }

  const answer = await readFilter(query, "departments", DepartmentsSchema);
  const departments = answer?.departments ?? [];
  const department = departments[(cycle - 1) % departments.length];

  return department === undefined ? [] : [department];
}

async function groupOf(query: PageFollowersQuery, round: number): Promise<FollowerGroup> {
  const [departments, levels] = await Promise.all([
    departmentsOf(query, round),
    levelsOf(query, round),
  ]);

  return { departments, levels };
}

async function startJob(
  query: PageFollowersQuery,
  { departments, levels }: FollowerGroup,
): Promise<JobState["job"]> {
  const { id: queryId, nextRunAt, spec } = query;
  const { linkedinUrl, productId } = spec;
  const reservation = `own_page_followers:${queryId}:${String(nextRunAt.getTime())}`;
  const treg = await reservedTreg({
    attempt: query,
    calls: 1,
    maxCostMicros,
    monthlyMaxMicros,
    operation,
    productId,
    queryId,
    reservation,
  });

  if (treg === null) {
    return null;
  }

  const keepWholePrice = async () =>
    repositories.providerUsage.settleCost(reservation, { costMicros: maxCostMicros, units: 0 });

  try {
    const answer = await treg.request({
      endpoint: `${API}.search`,
      method: "POST",
      params: {
        linkedinUrl,
        limit,
        ...(levels.length > 0 && { levels }),
        ...(departments.length > 0 && { departments }),
        clientRequestID: reservation,
      },
      maxCostUsd: maxCostMicros / COST_MICROS_PER_USD,
      item: 1,
      schema: StartedJobSchema,
    });

    if (answer === null) {
      return null;
    }

    await keepWholePrice();
    return { id: answer.jobID, reservation, startedAt: new Date() };
  } catch (err) {
    if (!(err instanceof VendorError && REFUSED_UNSENT.has(err.status))) {
      await keepWholePrice();
    }

    throw err;
  }
}

export async function pollOwnPageFollowers(query: PageFollowersQuery): Promise<JobPoll> {
  const { cursor } = query;
  const state = JobStateSchema.parse(cursor);
  const { job, lastStartedAt, round } = state;
  const isDue = lastStartedAt === null || Date.now() - lastStartedAt.getTime() >= everyMs;

  if (job !== null) {
    return {
      cursor,
      signals: [],
      collectNext: { externalRunId: job.id, delaySeconds: 0 },
    };
  }

  if (!isDue || !(await isAccountConfirmed(query))) {
    return { cursor, signals: [] };
  }

  const started = await startJob(query, await groupOf(query, round));

  if (started === null) {
    return { cursor, signals: [] };
  }

  return {
    cursor: JSON.stringify({ job: started, lastStartedAt: started.startedAt, round }),
    signals: [],
    collectNext: {
      externalRunId: started.id,
      delaySeconds: shortestCheckMs / time.ONE_SECOND,
    },
  };
}

function headlineOf({ companyName, title }: Follower): string | null {
  return title && companyName ? `${title} at ${companyName}` : title;
}

function toFollowerSignal(
  follower: Follower,
  { linkedinUrl, productId }: PageFollowersQuery["spec"],
  readAt: Date,
): NewSignal {
  const { companyName, location, name, profileUrl } = follower;

  return {
    externalId: ownExternalId(`page_follow:${profileUrl}`, productId),
    kind: "engaging_own",
    url: profileUrl,
    authorName: name,
    authorHandle: null,
    authorProfileUrl: profileUrl,
    authorHeadline: headlineOf(follower),
    companyName,
    companyDomain: null,
    text: describeEngagement({
      did: "Follows your company page on LinkedIn",
      words: location ? `Based in ${location}.` : "",
    }),
    parentUrl: linkedinUrl,
    postedAt: readAt,
  };
}

function checkDelaySeconds(ageMs: number): number {
  const delayMs = Math.min(Math.max(ageMs, shortestCheckMs), longestCheckMs);
  return Math.round(delayMs / time.ONE_SECOND);
}

async function readJob(treg: TregClient, jobId: string): Promise<JobStatus | null> {
  return treg.request({
    endpoint: `${API}.job.status`,
    method: "GET",
    params: { jobID: jobId },
    maxCostUsd: FREE_CALL_MAX_COST_USD,
    item: `${jobId}:${String(Date.now())}`,
    schema: JobStatusSchema,
  });
}

async function readFollowers(treg: TregClient, jobId: string): Promise<Follower[]> {
  const answer = await treg.request({
    endpoint: `${API}.job.results`,
    method: "GET",
    params: { jobID: jobId, limit, offset: 0 },
    maxCostUsd: FREE_CALL_MAX_COST_USD,
    item: `${jobId}:${String(Date.now())}`,
    schema: ResultsSchema,
  });

  return answer?.results ?? [];
}

async function settleJob(reservation: string, { consumedCredits }: JobStatus): Promise<void> {
  if (consumedCredits !== null) {
    await repositories.providerUsage.settleCost(reservation, {
      costMicros: consumedCredits * ROW_COST_MICROS,
      units: consumedCredits,
    });
  }
}

async function readOrGiveUp<T>(
  { id: queryId }: PageFollowersQuery,
  ageMs: number,
  read: () => Promise<T>,
): Promise<T | null> {
  try {
    return await read();
  } catch (err) {
    if (ageMs < giveUpAfterMs) {
      throw err;
    }

    reportError(err, { extra: { phase: "own_page_followers", queryId } });
    return null;
  }
}

async function followersOf(
  query: PageFollowersQuery,
  { id: jobId, startedAt }: NonNullable<JobState["job"]>,
  status: string | undefined,
): Promise<Follower[] | null> {
  switch (status) {
    case "completed":
      return readOrGiveUp(query, Date.now() - startedAt.getTime(), async () =>
        noneIfOptedOut(async () => readFollowers(freeTreg(query), jobId)),
      );
    case "no_results":
      return [];
    default:
      return null;
  }
}

export async function collectOwnPageFollowers(
  query: PageFollowersQuery,
  jobId: string,
): Promise<JobPoll | null> {
  const { cursor, id: queryId, spec } = query;
  const state = JobStateSchema.parse(cursor);
  const { job } = state;

  if (job?.id !== jobId || !(await isAccountConfirmed(query))) {
    return null;
  }

  const treg = freeTreg(query);
  const ageMs = Date.now() - job.startedAt.getTime();
  const answer = await readOrGiveUp(query, ageMs, async () => readJob(treg, jobId));
  const status = answer?.status;
  const hasEnded = FINAL_STATUSES.has(status);

  if (!hasEnded && ageMs < giveUpAfterMs) {
    return {
      cursor,
      signals: [],
      collectNext: { externalRunId: jobId, delaySeconds: checkDelaySeconds(ageMs) },
    };
  }

  if (answer !== null && hasEnded) {
    await settleJob(job.reservation, answer);
  }

  const followers = await followersOf(query, job, status);

  if (followers === null) {
    reportMessage("A LinkedIn follower job ended without followers", "warning", {
      extra: { jobId, queryId, status: status ?? null },
    });
    return { cursor: JSON.stringify({ ...state, job: null }), signals: [] };
  }

  const readAt = new Date();

  console.log(
    JSON.stringify({
      message: "followers_read",
      queryId,
      bought: answer?.consumedCredits,
      kept: followers.length,
    }),
  );

  return {
    cursor: JSON.stringify({ ...state, job: null, round: state.round + 1 }),
    signals: followers.map((follower) => toFollowerSignal(follower, spec, readAt)),
  };
}

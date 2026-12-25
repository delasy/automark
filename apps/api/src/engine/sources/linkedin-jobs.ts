import type { SignalQuery } from "@huglead/db";
import * as z from "zod";
import { engineConstants } from "../constants.js";
import { startEventRead } from "../event-read.js";
import { textTerms } from "../fingerprint.js";
import { isEventOn, OPENING_EVENTS } from "../profile/buying-events.js";
import { COST_MICROS_PER_USD, type TregClient } from "../vendors/treg.js";
import { OptionalTextSchema, usableItems } from "../vendors/vendor-answer.js";
import { JsonTextSchema } from "../vendors/vendor-request.js";
import type { NewSignal, PollResult } from "./adapter.js";

const ENDPOINT = "harvestapi.linkedin.search.jobs";
const FIRST_PAGE = 1;
const PAGES = 2;
const MAX_REMEMBERED = 300;
const REMEMBERED_TITLE_LENGTH = 80;
const SEVERAL_ROLES = 3;
const NAMED_TITLES = 2;

const OpeningSchema = z
  .object({
    id: z.union([z.string().min(1), z.int()]).transform(String),
    url: z.httpUrl(),
    title: z.string().trim().min(1),
    postedDate: z.string().pipe(z.coerce.date()),
    company: z.object({
      name: z.string().trim().min(1),
      universalName: OptionalTextSchema,
      linkedinUrl: OptionalTextSchema,
    }),
    location: z.object({ linkedinText: OptionalTextSchema }).nullable().catch(null),
  })
  .transform(({ company, location, postedDate, ...opening }) => ({
    ...opening,
    companyKey: company.universalName || textTerms(company.name).join(" "),
    companyName: company.name,
    companyUrl: company.linkedinUrl,
    location: location?.linkedinText ?? null,
    postedAt: postedDate,
  }));

const OpeningsAnswerSchema = z
  .object({ elements: usableItems(OpeningSchema) })
  .transform(({ elements }) => elements);

const RememberedSchema = z.object({
  id: z.string(),
  company: z.string(),
  title: z.string(),
  postedAt: z.number(),
});

const RememberedOpeningsSchema = JsonTextSchema.pipe(z.array(RememberedSchema))
  .nullable()
  .catch(null);

type Opening = z.infer<typeof OpeningSchema>;
type Remembered = z.infer<typeof RememberedSchema>;
type JobsSpec = Extract<SignalQuery["spec"], { type: "jobs" }>;

async function readOpenings(
  treg: TregClient,
  { location, search }: JobsSpec,
  oldest: number,
): Promise<Opening[]> {
  const openings = new Map<string, Opening>();

  for (let page = FIRST_PAGE; page <= PAGES; page += 1) {
    const found = await treg.request({
      endpoint: ENDPOINT,
      method: "GET",
      params: {
        search,
        ...(location === null ? {} : { location }),
        sortBy: "date",
        postedLimit: "month",
        page,
      },
      maxCostUsd: engineConstants.jobSearch.maxCostMicros / PAGES / COST_MICROS_PER_USD,
      item: page,
      schema: OpeningsAnswerSchema,
    });

    if (found === null || found.length === 0) {
      break;
    }

    for (const opening of found) {
      openings.set(opening.id, opening);
    }
  }

  return [...openings.values()].filter(({ postedAt }) => postedAt.getTime() >= oldest);
}

function toRemembered({ companyKey, id, postedAt, title }: Opening): Remembered {
  return {
    id,
    company: companyKey,
    title: title.slice(0, REMEMBERED_TITLE_LENGTH),
    postedAt: postedAt.getTime(),
  };
}

function distinctTitles(openings: readonly Remembered[], companyKey: string): string[] {
  const titles = new Map<string, string>();

  for (const { company, title } of openings) {
    if (company === companyKey) {
      titles.set(textTerms(title).join(" "), title);
    }
  }

  return [...titles.values()];
}

function hiringSignal(
  { companyName, companyUrl, postedAt, url }: Opening,
  externalId: string,
  text: string,
): NewSignal {
  return {
    externalId,
    kind: "hiring",
    url,
    authorName: null,
    authorHandle: null,
    authorProfileUrl: null,
    authorHeadline: null,
    companyName,
    companyDomain: null,
    text,
    parentUrl: companyUrl,
    postedAt,
  };
}

function toOpeningSignal(opening: Opening): NewSignal {
  const { companyName, id, location, title } = opening;
  const place = location ? ` (${location})` : "";

  return hiringSignal(opening, `job:${id}`, `${companyName} is hiring: ${title}${place}.`);
}

function toSeveralRolesSignal(opening: Opening, titles: readonly string[]): NewSignal {
  const { companyKey, companyName, id } = opening;
  const named = titles.slice(0, NAMED_TITLES).join(", ");
  const others = String(titles.length - NAMED_TITLES);

  return hiringSignal(
    opening,
    `roles:${companyKey}:${id}`,
    `Hiring for several roles at ${companyName}: ${named} and ${others} more.\nPosted in the last 30 days: ${titles.join(", ")}.`,
  );
}

export async function pollJobs(
  query: SignalQuery,
  spec: JobsSpec,
): Promise<Pick<PollResult, "cursor" | "signals">> {
  const read = await startEventRead(query, {
    ...engineConstants.jobSearch,
    calls: PAGES,
    events: OPENING_EVENTS,
    item: FIRST_PAGE,
    operation: ENDPOINT,
    productId: spec.productId,
  });

  if (read === null) {
    return { cursor: query.cursor, signals: [] };
  }

  const { product, treg } = read;
  const oldest = Date.now() - engineConstants.signalMaxAgeMs;
  const known = (RememberedOpeningsSchema.parse(query.cursor) ?? []).filter(
    ({ postedAt }) => postedAt >= oldest,
  );
  const knownIds = new Set(known.map(({ id }) => id));
  const found = await readOpenings(treg, spec, oldest);
  const added = found.filter(({ id }) => !knownIds.has(id));
  const all = [...known, ...added.map(toRemembered)];

  const signals = [...Map.groupBy(added, ({ companyKey }) => companyKey)].flatMap(
    ([companyKey, [opening]]) => {
      const titles = distinctTitles(all, companyKey);
      const hasPassed =
        titles.length >= SEVERAL_ROLES && distinctTitles(known, companyKey).length < SEVERAL_ROLES;

      if (opening === undefined) {
        return [];
      }

      if (hasPassed && isEventOn(product, "hiring_surge")) {
        return [toSeveralRolesSignal(opening, titles)];
      }

      return isEventOn(product, "job_opening") ? [toOpeningSignal(opening)] : [];
    },
  );

  return {
    cursor: JSON.stringify(
      all.toSorted((left, right) => right.postedAt - left.postedAt).slice(0, MAX_REMEMBERED),
    ),
    signals,
  };
}

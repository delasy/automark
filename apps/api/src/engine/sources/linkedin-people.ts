import type { SignalQuery } from "@huglead/db";
import * as z from "zod";
import { engineConstants } from "../constants.js";
import { startEventRead } from "../event-read.js";
import { hasSameWords } from "../profile/competitors.js";
import { COST_MICROS_PER_USD, type TregClient } from "../vendors/treg.js";
import { OptionalTextSchema, usableItems } from "../vendors/vendor-answer.js";
import type { NewSignal, PollResult } from "./adapter.js";

const ENDPOINT = "contactout.people.search";
const FIRST_PAGE = 1;
const SENIOR_LEVELS = ["Owner / Founder", "CXO", "Partner", "VP", "Head", "Director"];

const monthFormat = new Intl.DateTimeFormat("en-US", {
  month: "long",
  timeZone: "UTC",
  year: "numeric",
});

const PageCursorSchema = z
  .string()
  .regex(/^[1-9]\d{0,5}$/)
  .transform(Number)
  .catch(FIRST_PAGE);

const WholeNumberSchema = z.union([z.int(), z.string().regex(/^\d+$/).transform(Number)]);

const RoleSchema = z.object({
  title: OptionalTextSchema,
  company_name: OptionalTextSchema,
  domain: OptionalTextSchema,
  is_current: z.boolean().catch(false),
  start_date_year: WholeNumberSchema.nullable().catch(null),
  start_date_month: WholeNumberSchema.pipe(z.int().min(1).max(12)).nullable().catch(null),
});

const CompanySchema = z.object({
  name: OptionalTextSchema,
  domain: OptionalTextSchema,
  industry: OptionalTextSchema,
  size: z.union([z.string(), z.number()]).transform(String).nullable().catch(null),
  country: OptionalTextSchema,
});

const PersonSchema = z.object({
  li_vanity: z.string().min(1),
  full_name: z.string().trim().min(1),
  headline: OptionalTextSchema,
  location: OptionalTextSchema,
  company: CompanySchema.nullable().catch(null),
  experience: z.array(RoleSchema).catch([]),
});

const ProfilesSchema = z.union([
  z.array(z.unknown()).max(0),
  z.record(z.string(), z.unknown()).transform((profiles): unknown[] => Object.entries(profiles)),
]);

const PeopleAnswerSchema = z
  .object({
    metadata: z.object({ total_results: z.int().nullable().catch(null) }),
    profiles: ProfilesSchema,
  })
  .transform(({ metadata, profiles }) => ({
    count: profiles.length,
    people: profiles,
    total: metadata.total_results,
  }))
  .pipe(
    z.object({
      count: z.int(),
      total: z.int().nullable(),
      people: usableItems(z.tuple([z.httpUrl(), PersonSchema])),
    }),
  );

type PeopleAnswer = z.infer<typeof PeopleAnswerSchema>;
type FoundPerson = PeopleAnswer["people"][number];
type PersonCompany = z.infer<typeof CompanySchema>;
type PeopleSpec = Extract<SignalQuery["spec"], { type: "people" }>;

interface NewRole {
  company: string;
  companyDomain: string | null;
  month: string;
  startedAt: number;
  title: string;
}

function toNewRole(role: z.infer<typeof RoleSchema>, now: number): NewRole[] {
  const { company_name: company, domain, is_current: isCurrent, title } = role;
  const { start_date_month: month, start_date_year: year } = role;

  if (!isCurrent || !company || !title || !month || !year) {
    return [];
  }

  const startedAt = Date.UTC(year, month - 1);
  const monthEnd = Date.UTC(year, month);
  const isNew = startedAt <= now && monthEnd > now - engineConstants.newRoleWindowMs;

  return isNew
    ? [{ company, companyDomain: domain, month: monthFormat.format(startedAt), startedAt, title }]
    : [];
}

function newestRole(roles: readonly z.infer<typeof RoleSchema>[], now: number): NewRole | null {
  const [newest] = roles
    .flatMap((role) => toNewRole(role, now))
    .toSorted((left, right) => right.startedAt - left.startedAt);

  return newest ?? null;
}

function companyFacts({ country, industry, size }: PersonCompany): string {
  const employees = size === null ? null : `${size.replace("_", "-")} employees`;
  return [industry, employees, country].filter((fact) => fact !== null && fact !== "").join(", ");
}

function toRoleSignal([profileUrl, person]: FoundPerson, readAt: Date): NewSignal[] {
  const role = newestRole(person.experience, readAt.getTime());

  if (role === null) {
    return [];
  }

  const { company, title } = role;
  const employer = hasSameWords(person.company?.name ?? "", company) ? person.company : null;
  const facts = employer === null ? "" : companyFacts(employer);

  return [
    {
      externalId: `role:${person.li_vanity}:${new Date(role.startedAt).toISOString().slice(0, 7)}`,
      kind: "job_change",
      url: profileUrl,
      authorName: person.full_name,
      authorHandle: person.li_vanity,
      authorProfileUrl: profileUrl,
      authorHeadline: person.headline || `${title} at ${company}`,
      companyName: company,
      companyDomain: role.companyDomain ?? employer?.domain ?? null,
      text: [
        `Started as ${title} at ${company} in ${role.month}.`,
        facts && `${company}: ${facts}.`,
        person.location && `Based in ${person.location}.`,
      ]
        .filter(Boolean)
        .join("\n"),
      parentUrl: null,
      postedAt: readAt,
    },
  ];
}

function filtersOf({ companySizes, event, industries, locations, titles }: PeopleSpec) {
  const filters = {
    job_title: titles,
    seniority: event === "decision_maker" ? SENIOR_LEVELS : [],
    industry: industries,
    company_size: companySizes,
    location: locations,
  };

  return Object.fromEntries(Object.entries(filters).filter(([, values]) => values.length > 0));
}

async function readPage(
  treg: TregClient,
  spec: PeopleSpec,
  page: number,
): Promise<PeopleAnswer | null> {
  const { maxCostMicros, pageSize } = engineConstants.peopleSearches[spec.event];

  return treg.request({
    endpoint: ENDPOINT,
    method: "POST",
    params: {
      ...filtersOf(spec),
      recently_changed_jobs: true,
      detailed_experience: true,
      reveal_info: false,
      page,
      page_size: pageSize,
    },
    maxCostUsd: maxCostMicros / COST_MICROS_PER_USD,
    item: page,
    schema: PeopleAnswerSchema,
  });
}

function isLastPage(answer: PeopleAnswer | null, page: number, pageSize: number): boolean {
  if (answer === null) {
    return true;
  }

  const { count, total } = answer;
  return total === null ? count < pageSize : page * pageSize >= total;
}

export async function pollPeople(
  query: SignalQuery,
  spec: PeopleSpec,
): Promise<Pick<PollResult, "cursor" | "signals">> {
  const { event, productId } = spec;
  const { maxCostMicros, monthlyMaxMicros, pageSize } = engineConstants.peopleSearches[event];
  const page = PageCursorSchema.parse(query.cursor);
  const read = await startEventRead(query, {
    calls: 1,
    events: [event],
    item: page,
    maxCostMicros,
    monthlyMaxMicros,
    operation: `${ENDPOINT}:${event}`,
    productId,
  });

  if (read === null) {
    return { cursor: query.cursor, signals: [] };
  }

  const answer = await readPage(read.treg, spec, page);
  const readAt = new Date();

  return {
    cursor: String(isLastPage(answer, page, pageSize) ? FIRST_PAGE : page + 1),
    signals: (answer?.people ?? []).flatMap((person) => toRoleSignal(person, readAt)),
  };
}

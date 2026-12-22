import { e2e, httpStatus, time } from "@automark/shared/constants";
import { TeamResponseSchema } from "@automark/shared/dtos";
import {
  request,
  type APIRequestContext,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import * as z from "zod";
import { apiBaseUrl, expect, webOrigin } from "../fixtures";
import { seedConsentCookie } from "./consent";
import type { ActiveTeam } from "./team";

const SUBJECT_EMAIL_PREFIX = "e2e-subject-";

const SUBJECT_EMAIL_DOMAIN = "example.com";

const TAG_RANDOM_CHARS = 4;

const NO_PLAN_FIXTURE_ACCESS = "no-plan";

const SessionUserSchema = z.object({
  user: z.object({ email: z.string(), image: z.string().nullish() }),
});

type SessionUser = z.infer<typeof SessionUserSchema>["user"];

type SubjectUser = Readonly<{ name: string; password: string }>;

export interface Subject {
  apiRequest: APIRequestContext;
  email: string;
  name: string;
  password: string;
  tag: string;
}

interface SignUpSubjectOptions {
  domain?: string;
  user?: SubjectUser;
}

interface SubjectTeamOptions {
  label?: string;
  noPlan?: boolean;
}

function apiContext(): Promise<APIRequestContext> {
  return request.newContext({
    baseURL: apiBaseUrl,
    extraHTTPHeaders: {
      Origin: webOrigin,
      [e2e.TEAM_FIXTURE_ACCESS_HEADER]: e2e.TEAM_FIXTURE_ACCESS_VALUE,
    },
  });
}

async function sessionUserViaApi(apiRequest: APIRequestContext): Promise<SessionUser | null> {
  const res = await apiRequest.get("/api/auth/get-session", {
    params: { disableCookieCache: "true" },
  });
  expect(res.status(), `reading the session failed: ${await res.text()}`).toBe(httpStatus.OK);

  const body: unknown = await res.json();
  return body === null ? null : SessionUserSchema.parse(body).user;
}

export function subjectTag(): string {
  const random = Math.floor(Math.random() * 36 ** TAG_RANDOM_CHARS).toString(36);
  return `${Date.now().toString(36)}${random.padStart(TAG_RANDOM_CHARS, "0")}`;
}

function subjectEmail(tag: string, label: string, domain = SUBJECT_EMAIL_DOMAIN): string {
  return `${SUBJECT_EMAIL_PREFIX}${tag}-${label.toLowerCase()}@${domain}`;
}

export async function signUpSubject(
  tag: string,
  label: string,
  { domain, user }: SignUpSubjectOptions = {},
): Promise<Subject> {
  const email = subjectEmail(tag, label, domain);
  const name = user?.name ?? `Subject ${label} ${tag}`;
  const { password } = user ?? e2e.CROSS_ACCOUNT_TEST_USER;
  const ctx = await apiContext();

  try {
    const signUp = await ctx.post("/api/auth/sign-up/email", { data: { email, name, password } });
    expect(signUp.ok(), `signing up ${email} failed: ${await signUp.text()}`).toBeTruthy();

    const signIn = await ctx.post("/api/auth/sign-in/email", { data: { email, password } });
    expect(signIn.ok(), `signing in ${email} failed: ${await signIn.text()}`).toBeTruthy();

    return { apiRequest: ctx, email, name, password, tag };
  } catch (error) {
    await ctx.dispose();
    throw error;
  }
}

export async function createSubjectTeam(
  subject: Subject,
  tag: string,
  { label, noPlan = false }: SubjectTeamOptions = {},
): Promise<ActiveTeam> {
  const suffix = label === undefined ? "" : `-${label.toLowerCase()}`;
  const res = await subject.apiRequest.post("/api/teams", {
    data: {
      name: label === undefined ? "Subject team" : `Subject team ${label} ${tag}`,
      slug: `e2e-subject-${tag}${suffix}`,
    },
    headers: noPlan ? { [e2e.TEAM_FIXTURE_ACCESS_HEADER]: NO_PLAN_FIXTURE_ACCESS } : undefined,
  });
  expect(res.status(), `creating the subject's team failed: ${await res.text()}`).toBe(
    httpStatus.CREATED,
  );

  const { data } = TeamResponseSchema.parse(await res.json());
  return { id: data.id, name: data.name, slug: data.slug };
}

export async function openSubjectPage(
  browser: Browser,
  subject: Subject,
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({
    baseURL: webOrigin,
    storageState: await subject.apiRequest.storageState(),
  });

  try {
    await seedConsentCookie(context);
    return { context, page: await context.newPage() };
  } catch (error) {
    await context.close();
    throw error;
  }
}

export async function disposeSubjects(subjects: ReadonlyArray<Subject>): Promise<void> {
  await Promise.all(subjects.map((subject) => subject.apiRequest.dispose()));
}

export async function waitPastCreatedSecond(createdAt: string): Promise<void> {
  const nextSecond = Date.parse(createdAt) + time.ONE_SECOND;
  await expect.poll(() => Date.now()).toBeGreaterThanOrEqual(nextSecond);
}

export async function sessionEmailViaApi(apiRequest: APIRequestContext): Promise<string | null> {
  return (await sessionUserViaApi(apiRequest))?.email ?? null;
}

export async function sessionImageViaApi(apiRequest: APIRequestContext): Promise<string | null> {
  return (await sessionUserViaApi(apiRequest))?.image ?? null;
}

export async function submitLoginForm(page: Page, email: string, password: string): Promise<void> {
  await page.getByRole("button", { name: "continue with email", exact: true }).click();

  const emailField = page.locator('input[name="email"]');
  await expect(emailField).toHaveValue("");
  await emailField.fill(email);
  await page.getByRole("button", { name: "continue" }).click();

  await expect(page.getByRole("heading", { name: "enter your password" })).toBeVisible();
  const passwordField = page.locator('input[name="password"]');
  await expect(passwordField).toHaveValue("");
  await passwordField.fill(password);
  await page.getByRole("button", { name: "sign in" }).click();
}

export async function signInStatusViaApi(email: string, password: string): Promise<number> {
  const ctx = await apiContext();

  try {
    const res = await ctx.post("/api/auth/sign-in/email", {
      data: { email, password },
      failOnStatusCode: false,
    });

    return res.status();
  } finally {
    await ctx.dispose();
  }
}

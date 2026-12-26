import { prisma, repositories, type SignalQuery } from "@huglead/db";
import { httpStatus, time } from "@huglead/shared/constants";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enqueue } from "../../src/engine/enqueue.js";
import { profileHash, removePerson } from "../../src/engine/person.js";
import { inUnpaidRun } from "../../src/engine/preview/unpaid-run.js";
import { type SourceProviders, switchProviders } from "../../src/engine/sources/provider-switch.js";
import type { SubscribeInput } from "../../src/engine/subscriptions.js";
import { VendorError } from "../../src/engine/vendor-error.js";
import { env } from "../../src/env.js";
import { poll, pollTimes, RETRIED, storedIds, subscribeTo } from "../helpers/engine-poll.js";
import { acmePlan, answerModel } from "../helpers/engine-profile.js";
import { deliverGradeJobs, resetEngine, storedQuery } from "../helpers/engine-source.js";
import { answerFetch, installFetchRoutes } from "../helpers/fetch-routes.js";

const { mockReportError, mockReportMessage } = vi.hoisted(() => ({
  mockReportError: vi.fn(),
  mockReportMessage: vi.fn(),
}));

vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: mockReportError,
  reportMessage: mockReportMessage,
}));

const NOW = new Date("2026-12-24T12:00:00.000Z");
const FIRST_SEARCH = `alternative to orbit since_time:${String(
  (NOW.getTime() - time.THIRTY_DAYS) / time.ONE_SECOND,
)}`;
const AN_HOUR_LATER_SEARCH = `alternative to orbit since_time:${String(
  (NOW.getTime() + time.ONE_HOUR - time.THIRTY_DAYS) / time.ONE_SECOND,
)}`;
const TREG_URL = "https://treg.to/call/anyapi.x.search.posts";
const TEXT = "Any alternative to Orbit for a two-person studio?";

function searchUrl(query: string, cursor?: string): string {
  const params = new URLSearchParams({ query, type: "Latest", ...(cursor && { cursor }) });
  return `https://api.socialdata.tools/twitter/search?${params.toString()}`;
}

function tweet(id: string, data: object = {}) {
  return {
    id_str: id,
    tweet_created_at: "2026-12-20T09:15:00.000000Z",
    text: null,
    full_text: TEXT,
    in_reply_to_status_id_str: null,
    user: {
      name: "Robin Example",
      screen_name: "robin_example",
      description: "Runs a two-person studio",
    },
    ...data,
  };
}

function tregPost(id: string, data: object = {}) {
  return {
    id,
    text: TEXT,
    authorName: "Robin Example",
    authorUsername: "robin_example",
    createdUtc: Date.parse("2026-12-20T09:15:00.000Z") / time.ONE_SECOND,
    ...data,
  };
}

function answerSocialData(query: string, tweets: object[], nextCursor?: string, cursor?: string) {
  return answerFetch(searchUrl(query, cursor), () =>
    Response.json({ next_cursor: nextCursor ?? null, tweets }),
  );
}

function failSocialData(status: number, query = FIRST_SEARCH, headers = {}): Request[] {
  return answerFetch(searchUrl(query), () => Response.json({}, { status, headers }));
}

function cutFirstReadShort(firstPage: object): void {
  answerSocialData(FIRST_SEARCH, [firstPage], "page-2");
  answerFetch(searchUrl(FIRST_SEARCH, "page-2"), () =>
    Response.json({}, { status: httpStatus.BAD_GATEWAY }),
  );
}

function answerTreg(items: object[]): Request[] {
  return answerFetch(TREG_URL, () =>
    Response.json(
      { output: { found: true, data: { items, nextCursor: "ignored" } }, costUsd: 0.5 },
      { headers: { "X-Treg-Cost-Micro": "750" } },
    ),
  );
}

async function subscribeX(
  spec: SubscribeInput["spec"] = { type: "phrase", phrase: 'Alternative to "Orbit"' },
): Promise<SignalQuery> {
  return subscribeTo("x", spec);
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  mockReportError.mockClear();
  mockReportMessage.mockClear();
  env.SOCIALDATA_API_KEY = "socialdata-test-key";
  env.TREG_TOKEN = "treg-test-token";
  env.OPENROUTER_API_KEY = "openrouter-test-key";
  await resetEngine();
  installFetchRoutes();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

afterAll(async () => {
  await resetEngine();
  await prisma.$disconnect();
});

describe("polling X on D1 (integration)", () => {
  it("stores matching posts, then asks only for posts after the newest one seen", async () => {
    const query = await subscribeX();
    answerSocialData(
      FIRST_SEARCH,
      [
        tweet("999", { in_reply_to_status_id_str: "900" }),
        tweet("1000", { full_text: "Orbit is down again" }),
        tweet("998", { user: { name: "No Handle" } }),
      ],
      "page-2",
    );
    const reworded = tweet("997", { full_text: "Which tool could replace Orbit?" });
    answerSocialData(FIRST_SEARCH, [reworded], "page-3", "page-2");
    answerSocialData(FIRST_SEARCH, [tweet("996")], "page-4", "page-3");

    await expect(poll(query)).resolves.toBe("acknowledged");

    await expect(storedIds()).resolves.toEqual(["996", "997", "999"]);
    await expect(prisma.signal.findFirst({ where: { externalId: "999" } })).resolves.toMatchObject({
      source: "x",
      kind: "asking",
      url: "https://x.com/robin_example/status/999",
      authorName: "Robin Example",
      authorHandle: "robin_example",
      authorProfileUrl: "https://x.com/robin_example",
      authorHeadline: "Runs a two-person studio",
      companyName: null,
      companyDomain: null,
      text: TEXT,
      parentUrl: "https://x.com/i/web/status/900",
      postedAt: new Date("2026-12-20T09:15:00.000Z"),
    });
    await expect(
      prisma.providerUsage.findMany({ orderBy: { units: "desc" } }),
    ).resolves.toMatchObject([
      { queryId: query.id, provider: "socialdata", units: 3, costMicros: 600 },
      { queryId: query.id, provider: "socialdata", units: 1, costMicros: 200 },
      { queryId: query.id, provider: "socialdata", units: 1, costMicros: 200 },
    ]);

    const next = answerSocialData("alternative to orbit since_id:1000", [tweet("1001")], "page-2");
    await expect(poll(query)).resolves.toBe("acknowledged");
    expect(next).toHaveLength(1);
    await expect(storedQuery(query)).resolves.toMatchObject({ cursor: "1001" });

    answerSocialData("alternative to orbit since_id:1001", [], "page-2");
    await expect(poll(query)).resolves.toBe("acknowledged");
    await expect(storedQuery(query)).resolves.toMatchObject({ cursor: "1001", runCount: 3 });
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it("keeps the first page when the second fails, and reads the whole first look again next time", async () => {
    const query = await subscribeX();
    await prisma.signalQuery.update({ where: { id: query.id }, data: { cursor: "page-9" } });
    cutFirstReadShort(tweet("999"));

    await expect(poll(query)).resolves.toBe("acknowledged");

    await expect(storedIds()).resolves.toEqual(["999"]);
    await expect(storedQuery(query)).resolves.toMatchObject({
      cursor: null,
      failureCount: 0,
      lastRunAt: null,
    });
    expect(mockReportError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ status: httpStatus.BAD_GATEWAY }),
      { extra: { phase: "x_next_page", queryId: query.id, page: 2 } },
    );

    vi.setSystemTime(NOW.getTime() + time.ONE_HOUR);
    answerSocialData(AN_HOUR_LATER_SEARCH, [tweet("999")], "page-2");
    answerSocialData(AN_HOUR_LATER_SEARCH, [tweet("998")], undefined, "page-2");
    await expect(poll(query)).resolves.toBe("acknowledged");

    await expect(storedIds()).resolves.toEqual(["998", "999"]);
    await expect(storedQuery(query)).resolves.toMatchObject({ cursor: "999" });
  });

  it("keeps a search whose first read was cut short when a round replaces those without a lead", async () => {
    const query = await subscribeX();
    const { id, productId } = await prisma.productQuery.findFirstOrThrow({
      where: { queryId: query.id },
    });
    await prisma.product.update({ where: { id: productId }, data: { status: "ready" } });
    answerModel({}, { ...acmePlan, x: [{ phrase: "orbit login tool", kind: "asking" }] });
    cutFirstReadShort(tweet("999", { full_text: "Orbit is down again" }));

    await poll(query);
    await enqueue({ type: "searches.extend", productId, round: 2, queryIds: [query.id] });
    await deliverGradeJobs();

    await expect(prisma.productQuery.findMany({ where: { productId } })).resolves.toMatchObject([
      { id, droppedAt: null },
    ]);
  });

  it("settles for the newest posts after three first reads were cut short", async () => {
    const query = await subscribeX();
    cutFirstReadShort(tweet("999"));

    await pollTimes(2, query);
    await expect(storedQuery(query)).resolves.toMatchObject({ cursor: null, lastRunAt: null });

    await poll(query);
    await expect(storedQuery(query)).resolves.toMatchObject({ cursor: "999", lastRunAt: NOW });

    const next = answerSocialData("alternative to orbit since_id:999", [tweet("1000")]);
    await poll(query);
    expect(next).toHaveLength(1);
    await expect(storedIds()).resolves.toEqual(["1000", "999"]);
  });

  it("asks nobody about a competitor", async () => {
    const linkedinUrl = "https://www.linkedin.com/company/orbit-example";
    const query = await subscribeX({ type: "competitor", domain: "orbit.example", linkedinUrl });

    await expect(poll(query)).resolves.toBe("acknowledged");

    expect(mockReportMessage).toHaveBeenCalledExactlyOnceWith(expect.any(String), "warning", {
      extra: { queryId: query.id },
    });
    await expect(prisma.providerUsage.count()).resolves.toBe(0);
  });
});

describe("switching X to its backup on D1 (integration)", () => {
  const providers: SourceProviders = {
    source: "x",
    primary: "socialdata",
    backupSecret: "TREG_TOKEN",
  };
  const ask = async () =>
    switchProviders(providers, {
      primary: async () => "primary",
      backup: async () => "backup",
      empty: "",
    });
  const askInPreview = async () =>
    inUnpaidRun({ kind: "preview", productId: "p_1", since: NOW }, ask);

  it("serves the third failure in a row, and the next hour, from the backup", async () => {
    const query = await subscribeX();
    const { nextRunAt } = await storedQuery(query);
    const primary = failSocialData(httpStatus.BAD_GATEWAY);
    const backup = answerTreg([tregPost("999"), tregPost("998", { text: "Orbit is down" })]);

    await expect(pollTimes(3, query)).resolves.toEqual([RETRIED, RETRIED, "acknowledged"]);

    expect(primary).toHaveLength(3);
    expect(backup).toHaveLength(1);
    await expect(backup[0]?.json()).resolves.toEqual({
      query: "alternative to orbit since:2026-11-24",
      queryType: "Latest",
      limit: 20,
    });
    expect(backup[0]?.headers.get("x-treg-route-max-cost")).toBe("0.002");
    expect(backup[0]?.headers.get("idempotency-key")).toBe(
      `${query.id}:${String(nextRunAt.getTime())}:anyapi.x.search.posts:1`,
    );
    await expect(storedIds()).resolves.toEqual(["999"]);
    await expect(prisma.providerUsage.findMany()).resolves.toMatchObject([
      { queryId: query.id, provider: "treg", units: 1, costMicros: 750 },
    ]);
    expect(mockReportMessage).toHaveBeenCalledExactlyOnceWith(expect.any(String), "warning", {
      extra: { source: "x", provider: "socialdata", code: null, status: httpStatus.BAD_GATEWAY },
    });

    vi.setSystemTime(NOW.getTime() + time.ONE_HOUR - 1);
    const recovered = answerSocialData("alternative to orbit since_id:999", [
      tweet("999"),
      tweet("1000"),
    ]);
    answerTreg([tregPost("998"), tregPost("999")]);
    await expect(poll(query)).resolves.toBe("acknowledged");
    expect(recovered).toHaveLength(0);
    await expect(storedQuery(query)).resolves.toMatchObject({ cursor: "999" });

    vi.setSystemTime(NOW.getTime() + time.ONE_HOUR);
    await expect(poll(query)).resolves.toBe("acknowledged");
    expect(recovered).toHaveLength(1);
    await expect(storedIds()).resolves.toEqual(["1000", "999"]);
    await expect(repositories.providerHealth.find("socialdata")).resolves.toMatchObject({
      failureCount: 0,
      suspendedUntil: null,
    });
    expect(mockReportMessage).toHaveBeenCalledTimes(1);
  });

  it("stores a post found by the primary and then by the backup once", async () => {
    const query = await subscribeX();
    answerSocialData(FIRST_SEARCH, [tweet("999")]);
    await poll(query);

    await prisma.signalQuery.update({ where: { id: query.id }, data: { cursor: null } });
    await repositories.providerHealth.suspend({
      now: NOW,
      provider: "socialdata",
      until: new Date(NOW.getTime() + time.ONE_HOUR),
    });
    const backup = answerTreg([tregPost("999", { authorUsername: "@robin_example" })]);
    await expect(poll(query)).resolves.toBe("acknowledged");

    expect(backup).toHaveLength(1);
    await expect(storedIds()).resolves.toEqual(["999"]);
  });

  it("suspends again when the first call after an hour fails", async () => {
    const query = await subscribeX();
    const primary = failSocialData(httpStatus.UNAUTHORIZED);
    answerFetch(TREG_URL, () => Response.json({ output: { found: false } }));

    await expect(pollTimes(3, query)).resolves.toEqual([
      "acknowledged",
      "acknowledged",
      "acknowledged",
    ]);
    await expect(storedQuery(query)).resolves.toMatchObject({ cursor: null, runCount: 1 });

    vi.setSystemTime(NOW.getTime() + time.ONE_HOUR);
    const stillDown = failSocialData(httpStatus.UNAUTHORIZED, AN_HOUR_LATER_SEARCH);
    answerFetch(TREG_URL, () => Response.json({ status: httpStatus.NOT_FOUND }));
    await pollTimes(2, query);
    await expect(storedQuery(query)).resolves.toMatchObject({ cursor: null, runCount: 3 });

    expect(primary).toHaveLength(3);
    expect(stillDown).toHaveLength(1);
    await expect(repositories.providerHealth.find("socialdata")).resolves.toMatchObject({
      failureCount: 4,
      suspendedUntil: new Date(NOW.getTime() + 2 * time.ONE_HOUR),
    });
    expect(mockReportMessage).toHaveBeenCalledTimes(2);
  });

  it("counts neither a 429 nor a bad request, and starts again after a success", async () => {
    const query = await subscribeX();
    failSocialData(httpStatus.BAD_GATEWAY);
    await pollTimes(2, query);

    failSocialData(httpStatus.TOO_MANY_REQUESTS, FIRST_SEARCH, { "Retry-After": "90" });
    await expect(poll(query)).resolves.toEqual({ retryAfterSeconds: 90 });
    failSocialData(httpStatus.UNPROCESSABLE_CONTENT);
    await expect(poll(query)).resolves.toBe("acknowledged");
    await expect(repositories.providerHealth.find("socialdata")).resolves.toMatchObject({
      failureCount: 2,
    });

    answerSocialData(FIRST_SEARCH, []);
    await poll(query);
    const { lastRunAt } = await storedQuery(query);
    expect(lastRunAt).toEqual(NOW);

    failSocialData(httpStatus.BAD_GATEWAY);
    await expect(pollTimes(2, query)).resolves.toEqual([RETRIED, RETRIED]);
    expect(mockReportMessage).not.toHaveBeenCalled();
  });

  it("moves to the backup at once on an empty balance, and back after a top-up", async () => {
    const query = await subscribeX();
    failSocialData(httpStatus.PAYMENT_REQUIRED);
    answerTreg([tregPost("999")]);

    await expect(poll(query)).resolves.toBe("acknowledged");
    await expect(storedIds()).resolves.toEqual(["999"]);

    const stillEmpty = failSocialData(
      httpStatus.PAYMENT_REQUIRED,
      "alternative to orbit since_id:999",
    );
    vi.setSystemTime(NOW.getTime() + time.FIFTEEN_MINUTES - 1);
    await expect(poll(query)).resolves.toBe("acknowledged");
    expect(stillEmpty).toEqual([]);

    expect(mockReportMessage).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining("Add money"),
      "error",
      {
        extra: {
          code: "insufficient_balance",
          provider: "socialdata",
          status: httpStatus.PAYMENT_REQUIRED,
        },
      },
    );

    vi.setSystemTime(NOW.getTime() + time.FIFTEEN_MINUTES);
    answerSocialData("alternative to orbit since_id:999", [tweet("1000")]);
    await expect(poll(query)).resolves.toBe("acknowledged");
    await expect(storedIds()).resolves.toEqual(["1000", "999"]);
  });

  it("leaves it to a paid search, for six hours, to find out that an empty balance is back", async () => {
    const until = new Date(NOW.getTime() + time.FIFTEEN_MINUTES);
    const suspend = async () =>
      repositories.providerHealth.suspend({ now: new Date(), provider: "socialdata", until });

    await suspend();
    vi.setSystemTime(until);
    await expect(askInPreview()).resolves.toBe("backup");
    await expect(ask()).resolves.toBe("primary");
    await expect(askInPreview()).resolves.toBe("primary");

    await suspend();
    vi.setSystemTime(until.getTime() + 6 * time.ONE_HOUR);
    await expect(askInPreview()).resolves.toBe("primary");
  });

  it("ends an outage's hour for a preview as for a paid search", async () => {
    const query = await subscribeX();
    failSocialData(httpStatus.BAD_GATEWAY);
    answerTreg([]);
    await pollTimes(3, query);

    vi.setSystemTime(NOW.getTime() + time.ONE_HOUR);
    await expect(askInPreview()).resolves.toBe("primary");
  });

  it("keeps failing on the primary without the backup's key, reported once a day", async () => {
    env.TREG_TOKEN = undefined;
    const query = await subscribeX();
    const primary = failSocialData(httpStatus.BAD_GATEWAY);

    await expect(pollTimes(5, query)).resolves.toEqual(Array.from({ length: 5 }, () => RETRIED));

    expect(primary).toHaveLength(5);
    await expect(storedQuery(query)).resolves.toMatchObject({ cursor: null, lastRunAt: null });
    await expect(repositories.providerHealth.find("socialdata")).resolves.toMatchObject({
      suspendedUntil: null,
    });
    expect(mockReportMessage).toHaveBeenCalledExactlyOnceWith(expect.any(String), "warning", {
      extra: { source: "x", missing: ["TREG_TOKEN"] },
    });
  });
});

describe("a provider that refuses for an opt-out, on D1 (integration)", () => {
  const PERSON = "https://www.linkedin.com/in/Robin-Example?trk=1";
  const linkedin: SourceProviders = {
    source: "linkedin",
    primary: "treg",
    backupSecret: "TREG_TOKEN",
  };

  const optedOut = async (): Promise<string[]> => {
    throw new VendorError("treg refused", {
      provider: "treg",
      retryable: false,
      code: "opted_out",
      status: httpStatus.UNAVAILABLE_FOR_LEGAL_REASONS,
    });
  };

  async function isRemoved(profileUrl: string): Promise<boolean> {
    const hash = profileHash(profileUrl);
    return (await repositories.removedPerson.findExisting([hash])).has(hash);
  }

  it.each(["https://www.linkedin.com/company/orbit-example", undefined])(
    "ends a call about %s as empty, without the backup or an opt-out",
    async (linkedinUrl) => {
      const backup = vi.fn(async () => ["post"]);

      await expect(
        switchProviders(linkedin, { primary: optedOut, backup, empty: [], linkedinUrl }),
      ).resolves.toEqual([]);

      expect(backup).not.toHaveBeenCalled();
      await expect(prisma.removedPerson.count()).resolves.toBe(0);
      await expect(repositories.providerHealth.find("treg")).resolves.toBeNull();
    },
  );

  it("ends an X poll served by the backup as empty", async () => {
    const query = await subscribeX();
    failSocialData(httpStatus.PAYMENT_REQUIRED);
    answerFetch(TREG_URL, () =>
      Response.json({}, { status: httpStatus.UNAVAILABLE_FOR_LEGAL_REASONS }),
    );

    await expect(poll(query)).resolves.toBe("acknowledged");
    await expect(storedQuery(query)).resolves.toMatchObject({ runCount: 1 });
  });

  it("removes the person a request named, and asks nobody about them again", async () => {
    const primary = vi.fn(optedOut);
    const backup = vi.fn(async () => ["post"]);
    const call = { primary, backup, empty: [], linkedinUrl: PERSON };

    await expect(switchProviders(linkedin, call)).resolves.toEqual([]);
    await expect(isRemoved("https://linkedin.com/in/robin-example")).resolves.toBe(true);

    await repositories.providerHealth.suspend({
      now: NOW,
      provider: "treg",
      until: new Date(NOW.getTime() + time.ONE_HOUR),
    });
    await expect(switchProviders(linkedin, call)).resolves.toEqual([]);

    expect(primary).toHaveBeenCalledTimes(1);
    expect(backup).not.toHaveBeenCalled();
  });

  it("asks about a person who has not opted out, and passes other errors on", async () => {
    await removePerson("https://www.linkedin.com/in/someone-else");
    const failure = new Error("mapping failed");
    const call = { backup: vi.fn(), empty: [], linkedinUrl: PERSON };

    await expect(
      switchProviders(linkedin, { ...call, primary: async () => ["post"] }),
    ).resolves.toEqual(["post"]);
    await expect(
      switchProviders(linkedin, { ...call, primary: vi.fn().mockRejectedValue(failure) }),
    ).rejects.toBe(failure);
    await expect(repositories.providerHealth.find("treg")).resolves.toMatchObject({
      failureCount: 0,
      suspendedUntil: null,
    });
  });
});

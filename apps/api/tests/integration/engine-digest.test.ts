import { type Prisma, prisma } from "@huglead/db";
import { httpStatus, time } from "@huglead/shared/constants";
import { createHmac, randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import { resetRateLimitFakes, sentJobs } from "../helpers/cloudflare-workers.js";
import { batchOf, delivery, outcomes } from "../helpers/engine-batch.js";
import {
  newSignal,
  resetEngine,
  seedSubscriber,
  type Subscriber,
} from "../helpers/engine-source.js";
import { answerFetch, installFetchRoutes } from "../helpers/fetch-routes.js";

const { mockReportError, mockReportMessage } = vi.hoisted(() => {
  process.env.E2E = "false";
  process.env.RESEND_API_KEY = "re_digest_test_key";
  process.env.WEBHOOK_SECRET = "webhook-test-secret";

  return { mockReportError: vi.fn(), mockReportMessage: vi.fn() };
});

vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: mockReportError,
  reportMessage: mockReportMessage,
}));

vi.mock("../../src/lib/claims.js", { spy: true });

const { app } = await import("../../src/app.js");
const { env } = await import("../../src/env.js");
const { consumeEngineBatch } = await import("../../src/engine/consumer.js");
const { enqueueDigests } = await import("../../src/engine/digest.js");
const claims = await import("../../src/lib/claims.js");

const SECRET = "webhook-test-secret";
const RESEND_URL = "https://api.resend.com/emails";
const NOW = new Date("2026-06-20T07:00:05.000Z");
const TOMORROW = new Date(NOW.getTime() + time.ONE_DAY);
const USER_ID_PREFIX = "digest-owner-";

const EmailSchema = z.object({
  to: z.string(),
  subject: z.string(),
  html: z.string(),
  text: z.string(),
  headers: z.record(z.string(), z.string()),
});

type Email = z.infer<typeof EmailSchema>;

interface SeededLead extends Partial<Prisma.LeadUncheckedCreateInput> {
  person?: string;
  signal?: Partial<Prisma.SignalUncheckedCreateInput>;
  whyNow?: string;
}

let requests: Request[];

async function sentEmails(): Promise<Email[]> {
  return Promise.all(
    requests.map(async (request) => EmailSchema.parse(await request.clone().json())),
  );
}

async function onlyEmail(): Promise<Email> {
  const [email, ...others] = await sentEmails();

  if (email === undefined || others.length > 0) {
    throw new Error(`Expected one email, got ${String(requests.length)}`);
  }

  return email;
}

async function leadsButton({ organizationId }: Subscriber): Promise<string> {
  const { slug } = await prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });
  return `Open your leads ${env.APP_URL}/${slug}`;
}

function leadRows({ text }: Email): string[] {
  return text.split("\n\n").slice(0, -4);
}

async function seedOwner(): Promise<{ id: string; email: string }> {
  const id = `${USER_ID_PREFIX}${randomUUID()}`;
  return prisma.user.create({ data: { id, email: `${id}@example.com`, name: "Invented Owner" } });
}

async function seedOwnedProduct(name: string, userId: string): Promise<Subscriber> {
  const product = await seedSubscriber(name);
  await prisma.organizationMember.create({
    data: { organizationId: product.organizationId, userId, role: "owner" },
  });

  return product;
}

async function seedLead(
  { id: productId, organizationId }: Subscriber,
  { person, signal, whyNow, ...data }: SeededLead = {},
): Promise<void> {
  const key = randomUUID();
  const topSignal =
    signal === undefined
      ? null
      : await prisma.signal.create({ data: { ...newSignal(key), source: "reddit", ...signal } });
  const lead = await prisma.lead.create({
    data: {
      productId,
      organizationId,
      personKey: key,
      topScore: 80,
      topSignalId: topSignal?.id,
      messages: {},
      createdAt: new Date(NOW.getTime() - time.ONE_HOUR),
      ...data,
      ...(person === undefined
        ? {}
        : {
            personId: (
              await prisma.person.create({
                data: { profileUrl: `https://forum.example/user/${key}`, name: person },
              })
            ).id,
          }),
    },
  });

  if (topSignal !== null) {
    await prisma.signalGrade.create({
      data: {
        productId,
        organizationId,
        signalId: topSignal.id,
        leadId: lead.id,
        score: lead.topScore,
        whyNow,
      },
    });
  }
}

async function deliver(organizationIds: readonly string[], attempt = 1): Promise<void> {
  await consumeEngineBatch(
    batchOf(
      ...organizationIds.map((organizationId) =>
        delivery(
          `${organizationId}-${String(attempt)}`,
          { type: "digest.send", organizationId },
          attempt,
        ),
      ),
    ),
  );
}

function tokenOf(userId: string, secret = SECRET): string {
  return createHmac("sha256", secret).update(`digest_unsubscribe:${userId}`).digest("hex");
}

function unsubscribePath(userId: string, token: string | null = tokenOf(userId)): string {
  const query = token === null ? "" : `?token=${encodeURIComponent(token)}`;
  return `/api/email/unsubscribe/${userId}${query}`;
}

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.mocked(claims.claimOnce).mockClear();
  mockReportError.mockClear();
  mockReportMessage.mockClear();
  resetRateLimitFakes();
  await resetEngine();
  installFetchRoutes();
  requests = answerFetch(RESEND_URL, () => Response.json({ id: "email-1" }));
});

afterEach(() => {
  env.WEBHOOK_SECRET = SECRET;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

afterAll(async () => {
  await resetEngine();
  await prisma.user.deleteMany({ where: { id: { startsWith: USER_ID_PREFIX } } });
  await prisma.$disconnect();
});

describe("the daily email on D1 (integration)", () => {
  it("tells the owner of a paying organization once a day how many new leads there are, best first", async () => {
    const owner = await seedOwner();
    const product = await seedOwnedProduct("orbit", owner.id);
    const quiet = await seedOwnedProduct("quiet", owner.id);
    const lapsed = await seedOwnedProduct("lapsed", owner.id);
    const deleted = await seedOwnedProduct("deleted", owner.id);
    const ownerless = await seedSubscriber("ownerless");
    await prisma.organizationSubscription.update({
      where: { organizationId: lapsed.organizationId },
      data: { status: "canceled" },
    });
    await prisma.organization.update({
      where: { id: deleted.organizationId },
      data: { deletedAt: NOW },
    });
    await Promise.all([lapsed, deleted, ownerless].map((organization) => seedLead(organization)));

    await seedLead(product, { topScore: 99, status: "contacted", person: "Handled Invented" });
    await seedLead(product, { topScore: 99, status: "rejected", person: "Rejected Invented" });
    await seedLead(product, {
      topScore: 95,
      person: "Ada Invented",
      signal: { authorName: "ada_the_poster", url: "https://forum.example/posts/ada" },
      whyNow: "Her trial of Orbit ends on Friday.",
    });
    await seedLead(product, {
      topScore: 90,
      status: "ready",
      createdAt: new Date(NOW.getTime() - 2 * time.ONE_HOUR),
      signal: { source: "x", authorHandle: "@bo_invented", url: "https://x.example/posts/bo" },
    });
    await seedLead(product, {
      topScore: 90,
      signal: {
        source: "linkedin",
        authorName: "Cy <b>Invented</b>",
        authorHandle: "cy",
        url: "https://posts.example/cy",
      },
      whyNow: "Asked for {{unsubscribeUrl}} &\nmoves on Monday.",
    });
    await seedLead(product, { topScore: 71 });
    await seedLead(product, { topScore: 70 });

    await enqueueDigests();
    await enqueueDigests();
    const queued = sentJobs.map((job) =>
      job.type === "digest.send" ? job.organizationId : job.type,
    );
    const expected = [product.organizationId, ownerless.organizationId];
    expect(queued.toSorted()).toEqual([...expected, ...expected].toSorted());

    await deliver([...queued, quiet.organizationId, lapsed.organizationId, deleted.organizationId]);

    const email = await onlyEmail();
    expect(email).toMatchObject({ to: owner.email, subject: "5 new leads for orbit" });
    expect(leadRows(email)).toEqual([
      "5 new leads for orbit",
      "Ada Invented",
      "Her trial of Orbit ends on Friday.",
      "On Reddit · Open the link https://forum.example/posts/ada",
      "Cy <b>Invented</b>",
      "Asked for {{unsubscribeUrl}} & moves on Monday.",
      "On LinkedIn · Open the link https://posts.example/cy",
      "@bo_invented",
      "On X · Open the link https://x.example/posts/bo",
      "And 2 more",
      await leadsButton(product),
    ]);
    expect(email.html).toContain("Cy &lt;b&gt;Invented&lt;/b&gt;");
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it("sends the email a message queued before the rename asks for", async () => {
    const owner = await seedOwner();
    const product = await seedOwnedProduct("orbit", owner.id);
    await seedLead(product);

    await consumeEngineBatch(
      batchOf(delivery("former", { type: "digest.send", teamId: product.organizationId })),
    );

    expect(outcomes.get("former")).toBe("acknowledged");
    expect(mockReportMessage).not.toHaveBeenCalled();
    await expect(onlyEmail()).resolves.toMatchObject({
      to: owner.email,
      subject: "1 new lead for orbit",
    });
  });

  it("names a lead by its company or its source, cuts a long name and copes without a post", async () => {
    const owner = await seedOwner();
    const product = await seedOwnedProduct("orbit", owner.id);
    await seedLead(product, { topScore: 90, person: "Invented ".repeat(20) });
    await seedLead(product, { topScore: 85, signal: { source: "web", companyName: "Orbit Ltd" } });
    await seedLead(product, { topScore: 80, signal: { url: "https://forum.example/posts/1" } });

    await deliver([product.organizationId]);

    const [, longName = "", ...rows] = leadRows(await onlyEmail());
    expect(longName).toHaveLength(80);
    expect(longName).toMatch(/^Invented Invented .*…$/);
    expect(rows).toEqual([
      "On the web",
      "Orbit Ltd",
      expect.stringMatching(/^On the web · Open the link https:/),
      "Someone on Reddit",
      "On Reddit · Open the link https://forum.example/posts/1",
      await leadsButton(product),
    ]);
  });

  it("tries a failed send again, delivers it once, and keeps the address out of the report", async () => {
    const owner = await seedOwner();
    const product = await seedOwnedProduct("orbit", owner.id);
    await seedLead(product);
    const refused = answerFetch(RESEND_URL, () =>
      Response.json(
        { name: "validation_error", message: `${owner.email} is not allowed` },
        { status: httpStatus.UNPROCESSABLE_CONTENT },
      ),
    );

    await deliver([product.organizationId]);
    expect(refused).toHaveLength(1);
    expect(outcomes.get(`${product.organizationId}-1`)).toEqual({ retryAfterSeconds: 30 });
    expect(mockReportError).toHaveBeenCalledExactlyOnceWith(
      new Error("Resend send failed (validation_error): HTTP 422"),
      {
        extra: { type: "digest.send", attempt: 1, organizationId: product.organizationId },
      },
    );

    requests = answerFetch(RESEND_URL, () => Response.json({ id: "email-1" }));
    await deliver([product.organizationId], 2);
    await deliver([product.organizationId], 3);
    await expect(onlyEmail()).resolves.toMatchObject({
      to: owner.email,
      subject: "1 new lead for orbit",
    });
    const key = `engine:digest:${product.organizationId}:2026-06-20`;
    expect([...refused, ...requests].map(({ headers }) => headers.get("idempotency-key"))).toEqual([
      key,
      key,
    ]);
  });

  it("sends nothing and tries again while the opt-out cannot be read", async () => {
    const owner = await seedOwner();
    const product = await seedOwnedProduct("orbit", owner.id);
    await seedLead(product);
    const failure = new Error("claims unavailable");
    vi.mocked(claims.readClaim).mockRejectedValueOnce(failure);

    await deliver([product.organizationId]);

    expect(requests).toHaveLength(0);
    expect(outcomes.get(`${product.organizationId}-1`)).toEqual({ retryAfterSeconds: 30 });
    expect(mockReportError).toHaveBeenCalledExactlyOnceWith(failure, expect.anything());
  });

  it("sends nothing without the secret that signs its link, and reports that once", async () => {
    const owner = await seedOwner();
    const organizations = [
      await seedOwnedProduct("orbit", owner.id),
      await seedOwnedProduct("comet", owner.id),
    ];
    await Promise.all(organizations.map((organization) => seedLead(organization)));
    env.WEBHOOK_SECRET = undefined;

    await deliver(organizations.map(({ organizationId }) => organizationId));

    expect(requests).toHaveLength(0);
    expect(mockReportMessage).toHaveBeenCalledExactlyOnceWith(expect.any(String), "warning", {
      extra: { missing: ["WEBHOOK_SECRET"] },
    });
  });
});

describe("/api/email/unsubscribe/:userId (integration)", () => {
  it("shows a page on GET, turns the email off for all the person's organizations on POST, and back on", async () => {
    const owner = await seedOwner();
    const other = await seedOwner();
    const organizations = [
      await seedOwnedProduct("orbit", owner.id),
      await seedOwnedProduct("comet", owner.id),
      await seedOwnedProduct("other", other.id),
    ];
    const organizationIds = organizations.map(({ organizationId }) => organizationId);
    await Promise.all(organizations.map((organization) => seedLead(organization)));
    await Promise.all(
      organizations.map((organization) => seedLead(organization, { createdAt: NOW })),
    );

    await deliver(organizationIds);
    const emails = await sentEmails();
    expect(emails.map(({ to }) => to).toSorted()).toEqual(
      [owner.email, owner.email, other.email].toSorted(),
    );
    const link = `${env.BASE_URL}${unsubscribePath(owner.id)}`;
    const [email] = emails.filter(({ to }) => to === owner.email);
    expect(email?.headers).toEqual({
      "List-Unsubscribe": `<${link}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    });
    expect(email?.html).toContain(`href="${link}"`);

    const opened = await app.request(link);
    expect(opened.status).toBe(httpStatus.OK);
    expect(opened.headers.get("cache-control")).toBe("no-store");
    const page = await opened.text();
    expect(page).toContain("Turn off the daily email?");
    expect(page).toContain('<form method="post">');
    await expect(claims.readClaim(`engine:digest-off:${owner.id}`)).resolves.toBeNull();

    const post = async (body: string, origin: string): Promise<Response> =>
      app.request(link, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", origin },
        body,
      });
    const oneClick = async (): Promise<Response> =>
      post("List-Unsubscribe=One-Click", "https://mail.example");
    const first = await oneClick();
    const second = await oneClick();
    expect([first.status, second.status]).toEqual([httpStatus.OK, httpStatus.OK]);
    const turnedOff = await first.text();
    expect(turnedOff).toContain("The daily email is off");
    expect(turnedOff).toMatch(/<button[^>]* name="daily_email" value="on">Turn it back on</u);
    await expect(second.text()).resolves.toBe(turnedOff);
    await expect((await app.request(link)).text()).resolves.toBe(turnedOff);

    requests.length = 0;
    vi.setSystemTime(TOMORROW);
    await deliver(organizationIds);
    await expect(onlyEmail()).resolves.toMatchObject({ to: other.email });

    requests.length = 0;
    const turnedOn = await post("daily_email=on", env.BASE_URL);
    expect(turnedOn.status).toBe(httpStatus.OK);
    await expect(turnedOn.text()).resolves.toContain("The daily email is on");
    await deliver(organizationIds, 2);
    expect((await sentEmails()).map(({ to }) => to)).toEqual([owner.email, owner.email]);
  });

  it.each([
    { sent: "no token", token: () => null },
    { sent: "a wrong token", token: () => "0".repeat(64) },
    { sent: "another person's token", token: () => tokenOf("someone-else") },
    { sent: "a token made with another secret", token: (id: string) => tokenOf(id, "other") },
    { sent: "any token while no secret is set", token: tokenOf, secret: undefined },
  ])("answers $sent with 401 and changes nothing", async ({ token, ...testCase }) => {
    const userId = randomUUID();
    env.WEBHOOK_SECRET = "secret" in testCase ? testCase.secret : SECRET;

    for (const method of ["GET", "POST"]) {
      const res = await app.request(unsubscribePath(userId, token(userId)), { method });

      expect(res.status).toBe(httpStatus.UNAUTHORIZED);
      await expect(res.text()).resolves.toContain("This link doesn't work");
    }

    await expect(claims.readClaim(`engine:digest-off:${userId}`)).resolves.toBeNull();
  });

  it("answers 500 and reports it when the choice cannot be stored", async () => {
    const failure = new Error("claims unavailable");
    vi.mocked(claims.claimOnce).mockRejectedValueOnce(failure);

    const res = await app.request(unsubscribePath(randomUUID()), { method: "POST" });

    expect(res.status).toBe(httpStatus.INTERNAL_SERVER_ERROR);
    await expect(res.text()).resolves.not.toContain("The daily email is off");
    expect(mockReportError).toHaveBeenCalledExactlyOnceWith(failure);
  });
});

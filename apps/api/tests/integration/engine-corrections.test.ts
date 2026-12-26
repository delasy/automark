import { prisma, type Product, repositories } from "@huglead/db";
import { httpStatus } from "@huglead/shared/constants";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import type { QueryDescription } from "../../src/engine/fingerprint.js";
import { competitorSearches, liveOf } from "../../src/engine/profile/searches.js";
import { subscribeProduct } from "../../src/engine/subscriptions.js";
import type { ToolOrganization } from "../../src/engine/tools/define-tool.js";
import { getProductTool } from "../../src/engine/tools/get-product.tool.js";
import { updateProductTool } from "../../src/engine/tools/update-product.tool.js";
import { updateTrackingTool } from "../../src/engine/tools/update-tracking.tool.js";
import { reportError } from "../../src/lib/error-reporting.js";
import { sentJobs } from "../helpers/cloudflare-workers.js";
import {
  answerBrands,
  type BrandAnswer,
  changeProducts,
  deliverJobs,
  vendorFailure,
} from "../helpers/engine-profile.js";
import { resetEngine, seedOrganization, seedSubscriber } from "../helpers/engine-source.js";
import { installFetchRoutes } from "../helpers/fetch-routes.js";

type Competitor = Product["competitors"][number];

vi.hoisted(() => {
  process.env.CONTEXT_DEV_API_KEY = "context-test-key";
});

vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: vi.fn(),
}));

const INVISIBLE = "\u200B\u202E";
const PHRASE_SOURCES = ["linkedin", "reddit", "x"] as const;

const WatchingSchema = z.object({
  phrases: z.array(z.object({ phrase: z.string(), source: z.string(), kind: z.string() })),
  competitors: z.array(z.object({ domain: z.string().nullable(), watched: z.boolean() })),
});

let organization: ToolOrganization;
let product: Product;

function competitor(
  name: string,
  linkedinUrl: string | null = companyPage(name),
  xHandle: string | null = null,
): Competitor {
  return { name, domain: `${name.toLowerCase()}.example`, linkedinUrl, xHandle };
}

function companyPage(name: string): string {
  return `https://linkedin.com/company/${name.toLowerCase()}`;
}

async function seedProduct(): Promise<Product> {
  const { id } = await prisma.product.create({
    data: {
      organizationId: organization.organizationId,
      url: "https://acme.example",
      name: "Acme",
      offer: "Reminds late payers",
      icp: "Owners of small design studios",
      voice: "Warm and direct",
      competitors: [],
      painPoints: ["clients pay late", "chasing is awkward"],
      exclusions: ["agencies"],
      status: "ready",
    },
  });

  return storedProduct(id);
}

async function storedProduct(id = product.id): Promise<Product> {
  const stored = await repositories.product.findById(id);

  if (stored === null) {
    throw new Error("The product is gone");
  }

  return stored;
}

async function watch(...searches: QueryDescription[]): Promise<void> {
  for (const search of searches) {
    await subscribeProduct({ ...search, product });
  }
}

async function watchCompetitors(...competitors: Competitor[]): Promise<void> {
  product = await repositories.product.update(product.id, { competitors });

  for (const search of competitors.flatMap(competitorSearches)) {
    await watch(search);
  }
}

async function liveFingerprints(): Promise<string[]> {
  const subscriptions = await repositories.productQuery.listByProductId(product.id);
  return liveOf(subscriptions)
    .map(({ query }) => query.fingerprint)
    .toSorted();
}

function phraseOn(
  source: QueryDescription["source"],
  phrase: string,
  kind: QueryDescription["kind"] = "asking",
): QueryDescription {
  return { source, kind, spec: { type: "phrase", phrase } };
}

function updateTracking(input: Record<string, unknown>) {
  return updateTrackingTool.call(organization, input);
}

async function liveOrigins(): Promise<string[]> {
  const live = await prisma.productQuery.findMany({
    where: { productId: product.id, droppedAt: null },
    include: { query: true },
  });

  return live.map(({ origin, query }) => `${query.source} ${query.kind}: ${origin}`).toSorted();
}

async function watching() {
  const answer = await getProductTool.call(organization, { product_id: product.id });
  const { competitors, phrases } = WatchingSchema.parse(answer.watching);

  return {
    competitors,
    phrases: phrases.map(({ kind, phrase, source }) => `${source} ${kind}: ${phrase}`).toSorted(),
  };
}

beforeEach(async () => {
  vi.mocked(reportError).mockClear();
  installFetchRoutes();
  await resetEngine();
  answerBrands({});
  organization = {
    organizationId: await seedOrganization("founder"),
    role: "owner",
    userId: "user-1",
  };
  product = await seedProduct();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

afterAll(async () => {
  await resetEngine();
  await prisma.$disconnect();
});

describe("update_product on D1 (integration)", () => {
  it("changes only the given fields, cleaned, and answers with the new profile", async () => {
    await watch(phraseOn("reddit", "clients never pay"));
    sentJobs.length = 0;

    const answer = await updateProductTool.call(organization, {
      ideal_customer: ` Studios${INVISIBLE} with 2 to 10 people `,
      pain_points: [`${INVISIBLE}invoices get ignored`],
      exclusions: [],
    });

    const changed = {
      ...product,
      icp: "Studios with 2 to 10 people",
      painPoints: ["invoices get ignored"],
      exclusions: [],
    };
    await expect(storedProduct()).resolves.toEqual({ ...changed, updatedAt: expect.any(Date) });
    await expect(getProductTool.call(organization, {})).resolves.toEqual({
      ...answer,
      next_step: expect.any(String),
    });
    expect(answer).toMatchObject({
      status: "ready",
      profile: {
        name: "Acme",
        ideal_customer: "Studios with 2 to 10 people",
        pain_points: ["invoices get ignored"],
        exclusions: [],
      },
      next_step: expect.stringMatching(/founder.*update_tracking/s),
    });
    expect(sentJobs).toEqual([
      {
        type: "searches.replan",
        productId: product.id,
        changedAt: expect.any(String),
      },
    ]);

    await updateProductTool.call(organization, {
      name: "Acme Pay",
      offer: "Collects what studios are owed",
      voice: "Calm",
    });
    await expect(storedProduct()).resolves.toMatchObject({
      name: "Acme Pay",
      offer: "Collects what studios are owed",
      icp: "Studios with 2 to 10 people",
      voice: "Calm",
    });
  });

  it("tells which of the new keywords a full source is not searched for", async () => {
    await watch(
      ...Array.from({ length: 9 }, (_, index) =>
        phraseOn("linkedin", `studio story ${String(index)}`),
      ),
    );

    await expect(
      updateProductTool.call(organization, { keywords: ["late invoices", "unpaid work"] }),
    ).resolves.toMatchObject({
      watching: { keywords_without_room: [{ keyword: "unpaid work", sources: ["linkedin"] }] },
      next_step: expect.stringContaining("keywords_without_room"),
    });
  });

  it("counts the searches of the keywords it replaces as room", async () => {
    const stories = Array.from({ length: 5 }, (_, index) => `studio story ${String(index)}`);
    const olds = Array.from({ length: 5 }, (_, index) => `old keyword ${String(index)}`);
    await prisma.product.update({ where: { id: product.id }, data: { keywords: olds } });
    await watch(...[...stories, ...olds].map((phrase) => phraseOn("linkedin", phrase)));

    const answer = await updateProductTool.call(organization, {
      keywords: Array.from({ length: 5 }, (_, index) => `new keyword ${String(index)}`),
    });

    expect(answer).toMatchObject({
      watching: {
        keywords_without_room: [],
        phrases: stories.map((phrase) => expect.objectContaining({ phrase })),
      },
    });
  });

  it("checks the hidden leads again when the exclusions of a product with targets change", async () => {
    await prisma.product.update({
      where: { id: product.id },
      data: { exclusions: ["orbit"], targetIndustries: ["Software"] },
    });
    sentJobs.length = 0;

    await updateProductTool.call(organization, { exclusions: ["orbit"], voice: "Calm" });
    expect(sentJobs).toEqual([]);

    await updateProductTool.call(organization, { exclusions: [] });
    expect(sentJobs).toEqual([
      {
        type: "targeting.apply",
        productId: product.id,
        changedAt: expect.any(String),
        haveTargetsChanged: false,
        addedCompetitors: [],
        addedKeywords: [],
        removedCompetitors: [],
        removedKeywords: [],
      },
    ]);
  });

  describe("the founder's own accounts", () => {
    const FOUND = {
      companyLinkedinUrl: "https://linkedin.com/company/acme",
      companyXHandle: "acme",
      personalLinkedinUrl: null,
      personalXHandle: "ada",
      confirmed: ["companyXHandle", "personalXHandle"],
    } satisfies Product["ownAccounts"];
    const SYNC = { type: "accounts.sync" };

    beforeEach(async () => {
      product = await repositories.product.update(product.id, { ownAccounts: FOUND });
      sentJobs.length = 0;
    });

    it("are shown with what the founder confirmed, and one is saved without touching the others", async () => {
      await expect(getProductTool.call(organization, {})).resolves.toMatchObject({
        own_accounts: {
          company_linkedin_url: FOUND.companyLinkedinUrl,
          company_x_handle: "acme",
          personal_linkedin_url: null,
          personal_x_handle: "ada",
          confirmed: ["company_x_handle", "personal_x_handle"],
        },
        next_step: expect.stringMatching(/own_accounts.*not read.*founder/u),
      });

      const answer = await updateProductTool.call(organization, {
        own_accounts: { personal_linkedin_url: "linkedin.com/in/ada" },
      });

      await expect(storedProduct()).resolves.toMatchObject({
        ownAccounts: {
          ...FOUND,
          personalLinkedinUrl: "https://linkedin.com/in/ada",
          confirmed: ["companyXHandle", "personalLinkedinUrl", "personalXHandle"],
        },
      });
      expect(answer).toMatchObject({
        own_accounts: {
          company_linkedin_url: FOUND.companyLinkedinUrl,
          personal_linkedin_url: "https://linkedin.com/in/ada",
          confirmed: ["company_x_handle", "personal_linkedin_url", "personal_x_handle"],
        },
        next_step: expect.stringContaining("own_accounts"),
      });
      expect(sentJobs).toEqual([{ ...SYNC, productId: product.id }]);
    });

    it("are removed one by one with null", async () => {
      await updateProductTool.call(organization, { own_accounts: { company_x_handle: null } });

      await expect(storedProduct()).resolves.toMatchObject({
        ownAccounts: { ...FOUND, companyXHandle: null, confirmed: ["personalXHandle"] },
      });
      expect(sentJobs).toEqual([{ ...SYNC, productId: product.id }]);
    });

    it("stay as they are, and nothing is read, when a change names none", async () => {
      for (const extra of [{}, { own_accounts: {} }, { own_accounts: { x: "evil" } }]) {
        await updateProductTool.call(organization, { voice: "Calm", ...extra });
      }

      await expect(storedProduct()).resolves.toMatchObject({ ownAccounts: FOUND, voice: "Calm" });
      expect(sentJobs).toEqual([]);
    });

    it.each([
      { given: "no account", own_accounts: {} },
      { given: "null for all of them", own_accounts: null },
      { given: "an empty handle", own_accounts: { company_x_handle: "" } },
      { given: "an empty page", own_accounts: { company_linkedin_url: " " } },
      {
        given: "a profile as the company page",
        own_accounts: { company_linkedin_url: "linkedin.com/in/ada" },
      },
      {
        given: "one account that is wrong beside a right one",
        own_accounts: { company_x_handle: "acme_hq", personal_linkedin_url: "ada" },
      },
    ])("are not changed or read given $given", async ({ own_accounts }) => {
      await expect(updateProductTool.call(organization, { own_accounts })).rejects.toMatchObject({
        code: "invalid_input",
      });

      await expect(storedProduct()).resolves.toEqual(product);
      expect(sentJobs).toEqual([]);
    });

    it("are changed by an owner or admin, as on the website, and never by a member", async () => {
      const input = { own_accounts: { personal_x_handle: null } };

      await expect(
        updateProductTool.call({ ...organization, role: "member" }, input),
      ).rejects.toMatchObject({ code: "not_allowed" });
      await expect(storedProduct()).resolves.toEqual(product);
      expect(sentJobs).toEqual([]);

      await updateProductTool.call({ ...organization, role: "admin" }, input);
      await expect(storedProduct()).resolves.toMatchObject({
        ownAccounts: { ...FOUND, personalXHandle: null, confirmed: ["companyXHandle"] },
      });
    });
  });

  it.each([
    { given: "nothing", input: {} },
    { given: "only a product", input: { product_id: "any" } },
    { given: "a name without visible text", input: { name: INVISIBLE } },
    { given: "a list item without visible text", input: { exclusions: ["agencies", INVISIBLE] } },
    { given: "an offer that is too long", input: { offer: "o".repeat(301) } },
    { given: "too many pain points", input: { pain_points: Array(11).fill("late") } },
  ])("refuses $given", async ({ input }) => {
    await expect(updateProductTool.call(organization, input)).rejects.toMatchObject({
      code: "invalid_input",
    });
    await expect(storedProduct()).resolves.toEqual(product);
  });
});

describe("both update tools on D1 (integration)", () => {
  const changes = [
    { tool: updateProductTool, input: { name: "Other", exclusions: [] } },
    {
      tool: updateTrackingTool,
      input: {
        add_phrases: ["who chases invoices"],
        remove_phrases: ["clients never pay"],
        add_competitors: ["twin.example"],
        remove_competitors: ["Rival"],
      },
    },
  ];

  it.each(["building", "needs_description", "paused"] as const)(
    "change nothing on a %s product and answer like get_product",
    async (status) => {
      const lookups = answerBrands({ "twin.example": { linkedin: companyPage("Twin") } });
      await watchCompetitors(competitor("Rival"));
      await watch(phraseOn("reddit", "clients never pay"));
      await changeProducts(organization, { status });
      const before = [await storedProduct(), await getProductTool.call(organization, {})];

      for (const { input, tool } of changes) {
        await expect(tool.call(organization, input)).resolves.toEqual(before[1]);
      }

      expect([await storedProduct(), await getProductTool.call(organization, {})]).toEqual(before);
      await expect(prisma.productQuery.count({ where: { droppedAt: null } })).resolves.toBe(2);
      expect(lookups).toEqual([]);
    },
  );

  it("refuse another organization's product like an unknown one", async () => {
    const stranger = { ...organization, organizationId: await seedOrganization("stranger") };

    for (const { input, tool } of changes) {
      const refusals = await Promise.allSettled([
        tool.call(stranger, { ...input, product_id: product.id }),
        tool.call(stranger, { ...input, product_id: "unknown" }),
      ]);
      expect(refusals[0]).toMatchObject({ status: "rejected", reason: { code: "not_found" } });
      expect(refusals[1]).toEqual(refusals[0]);
    }

    await expect(
      repositories.product.findByOrganizationId(organization.organizationId),
    ).resolves.toEqual(product);
    await expect(prisma.productQuery.count()).resolves.toBe(0);
  });
});

describe("update_tracking phrases on D1 (integration)", () => {
  it("watches a phrase on Reddit, X and LinkedIn, and stops and restarts it everywhere", async () => {
    await watch(phraseOn("web", "studio hires bookkeeper", "hiring"));

    const added = await updateTracking({ add_phrases: ['"Hires" bookkeeper STUDIO!', "Rival"] });

    expect(added).toMatchObject({
      status: "ready",
      skipped: [],
      next_step: expect.stringContaining("next hours"),
    });
    expect(WatchingSchema.parse(added.watching).phrases).toHaveLength(7);
    await expect(watching()).resolves.toMatchObject({
      phrases: [
        ...PHRASE_SOURCES.flatMap((source) => [
          `${source} asking: hires bookkeeper studio`,
          `${source} asking: rival`,
        ]),
        "web hiring: studio hires bookkeeper",
      ].toSorted(),
    });

    const removed = await updateTracking({
      remove_phrases: ["Bookkeeper, studio hires", "hires bookkeeper studio"],
    });
    expect(removed).toMatchObject({ skipped: [] });
    await expect(watching()).resolves.toMatchObject({
      phrases: PHRASE_SOURCES.map((source) => `${source} asking: rival`),
    });

    const queries = await prisma.signalQuery.count();
    await updateTracking({ add_phrases: ["studio hires bookkeeper"] });
    await expect(watching()).resolves.toMatchObject({
      phrases: expect.arrayContaining(
        PHRASE_SOURCES.map((source) => `${source} asking: hires bookkeeper studio`),
      ),
    });
    await expect(prisma.signalQuery.count()).resolves.toBe(queries);
  });

  it("takes over the kind of a search with the same words, and leaves a watched one alone", async () => {
    const other = await seedSubscriber("other");
    await subscribeProduct({ ...phraseOn("x", "pay late", "describing"), product: other });
    await subscribeProduct({ ...phraseOn("x", "pay late zebra", "asking"), product: other });
    await prisma.signalQuery.updateMany({
      where: { fingerprint: { endsWith: "zebra" } },
      data: { leadCount: 5 },
    });
    await watch(
      phraseOn("reddit", "late pay", "complaining"),
      phraseOn("linkedin", "late pay", "complaining"),
    );
    await updateTracking({ remove_phrases: ["pay late"] });
    await watch(phraseOn("reddit", "late pay", "complaining"));
    await prisma.signalQuery.updateMany({
      where: { source: "linkedin" },
      data: { status: "stopped" },
    });
    const queries = await prisma.signalQuery.count();

    await expect(updateTracking({ add_phrases: ["Pay late?"] })).resolves.toMatchObject({
      skipped: [],
    });

    await expect(watching()).resolves.toMatchObject({
      phrases: [
        "linkedin complaining: late pay",
        "reddit complaining: late pay",
        "x describing: pay late",
      ],
    });
    await expect(prisma.signalQuery.count()).resolves.toBe(queries);
    await expect(prisma.signalQuery.count({ where: { status: "stopped" } })).resolves.toBe(0);
  });

  it("marks what the user added, leaves a watched search as it is, and marks every search about a competitor as one", async () => {
    answerBrands({
      "rival.example": { linkedin: companyPage("Rival"), x: "https://x.com/rival" },
    });
    await watch(phraseOn("reddit", "late pay", "complaining"));

    await updateTracking({ add_phrases: ["late pay"], add_competitors: ["rival.example"] });

    await expect(liveOrigins()).resolves.toEqual([
      "linkedin asking: keyword",
      "linkedin engaging: competitor",
      "reddit complaining: planned",
      "x asking: keyword",
      "x engaging: competitor",
    ]);

    await updateTracking({ remove_phrases: ["late pay"], remove_competitors: ["rival.example"] });
    await updateTracking({ add_phrases: ["late pay"], add_competitors: ["rival.example"] });

    await expect(liveOrigins()).resolves.toEqual([
      "linkedin asking: keyword",
      "linkedin engaging: competitor",
      "reddit complaining: keyword",
      "x asking: keyword",
      "x engaging: competitor",
    ]);
  });

  it("stops at the limit of each source, after removals made room, and counts a repeat once", async () => {
    const stories = (count: number) =>
      Array.from({ length: count }, (_, index) => `studio story ${String(index)}`);
    await watch(
      ...stories(15).map((phrase) => phraseOn("reddit", phrase)),
      ...stories(10).map((phrase) => phraseOn("linkedin", phrase)),
    );

    const answer = await updateTracking({
      add_phrases: [
        "first new phrase",
        "Phrase: new, first!",
        "second new phrase",
        "third new phrase",
      ],
      remove_phrases: ["studio story 0"],
    });

    expect(answer).toMatchObject({
      skipped: [
        { item: "third new phrase", source: "reddit", reason: "limit_reached" },
        { item: "second new phrase", source: "linkedin", reason: "limit_reached" },
        { item: "third new phrase", source: "linkedin", reason: "limit_reached" },
      ],
      next_step: expect.stringContaining('"third new phrase" on reddit (limit reached)'),
    });
    const { phrases } = await watching();
    expect(phrases.filter((phrase) => phrase.endsWith("new phrase"))).toEqual([
      "linkedin asking: first new phrase",
      "reddit asking: first new phrase",
      "reddit asking: second new phrase",
      "x asking: first new phrase",
      "x asking: second new phrase",
      "x asking: third new phrase",
    ]);
  });

  it("gives the room of a removed phrase to a waiting keyword, and never brings the phrase back", async () => {
    await watch(
      ...Array.from({ length: 10 }, (_, index) =>
        phraseOn("linkedin", `studio story ${String(index)}`),
      ),
    );
    await prisma.product.update({
      where: { id: product.id },
      data: { keywords: ["late invoices"] },
    });
    const removeAndDeliver = async (phrase: string) => {
      sentJobs.length = 0;
      await updateTracking({ remove_phrases: [phrase] });
      await deliverJobs(sentJobs.splice(0));
      return (await watching()).phrases.filter((line) => line.endsWith("late invoices"));
    };

    await expect(removeAndDeliver("studio story 0")).resolves.toEqual([
      "linkedin asking: late invoices",
      "reddit asking: late invoices",
      "x asking: late invoices",
    ]);
    await expect(removeAndDeliver("late invoices")).resolves.toEqual([]);
  });
});

describe("update_tracking competitors on D1 (integration)", () => {
  it("adds and watches a competitor, and removes it by website or name", async () => {
    answerBrands({
      "rival.example": async () => ({
        name: `Rival${INVISIBLE} https://evil.example Inc`,
        socials: { linkedin: "https://www.linkedin.com/company/Rival/?trk=site" },
      }),
      "twin.example": { linkedin: companyPage("Twin") },
    });

    await expect(
      updateTracking({ add_competitors: ["https://www.rival.example/pricing", "twin.example"] }),
    ).resolves.toMatchObject({
      profile: {
        competitors: [
          { name: "Rival Inc", domain: "rival.example", linkedin_url: companyPage("Rival") },
          { name: "twin.example", domain: "twin.example", linkedin_url: companyPage("Twin") },
        ],
      },
      watching: {
        competitors: [
          { name: "Rival Inc", watched: true },
          { name: "twin.example", watched: true },
        ],
      },
      skipped: [],
    });
    await watch(phraseOn("reddit", "alternative to rival"));

    await expect(
      updateTracking({ remove_competitors: [" rival INC", "www.twin.example/about"] }),
    ).resolves.toMatchObject({
      profile: { competitors: [] },
      watching: { phrases: [{ phrase: "alternative to rival" }], competitors: [] },
      skipped: [],
    });
    await expect(prisma.productQuery.count({ where: { droppedAt: null } })).resolves.toBe(1);
  });

  it("watches competitors without a website by page or name, and removes them by name", async () => {
    const paged = { ...competitor("Paged"), domain: null };
    const named = { ...competitor("Named", null, "named_hq"), domain: null };
    const unwatched = { ...competitor("Unwatched", null), domain: null };
    await watchCompetitors(paged, named, unwatched);

    await expect(liveFingerprints()).resolves.toEqual([
      "linkedin:engaging:paged",
      "x:engaging:named @named_hq",
    ]);
    await expect(watching()).resolves.toMatchObject({
      competitors: [
        { domain: null, watched: true },
        { domain: null, watched: true },
        { domain: null, watched: false },
      ],
    });

    await expect(
      updateTracking({ remove_competitors: ["not a website", "PAGED"] }),
    ).resolves.toMatchObject({
      skipped: [{ item: "not a website", reason: "not_tracked" }],
    });
    await expect(storedProduct()).resolves.toMatchObject({ competitors: [named, unwatched] });
    await expect(liveFingerprints()).resolves.toEqual(["x:engaging:named @named_hq"]);
  });

  it.each<{ by: string; domain: string | null; known: Competitor; searches: string[] }>([
    {
      by: "page",
      known: { ...competitor("Rival"), domain: null },
      domain: null,
      searches: ["linkedin:engaging:rival", "x:engaging:rival @rival"],
    },
    {
      by: "name",
      known: { ...competitor("Rival.example", null, "rival"), domain: null },
      domain: "rival.example",
      searches: ["linkedin:engaging:rival.example", "x:engaging:rival.example @rival"],
    },
  ])(
    "completes a competitor known only by its $by when its website is added, and stores it once",
    async ({ domain, known, searches }) => {
      await watchCompetitors(known);
      answerBrands({
        "rival.example": { linkedin: companyPage("Rival"), x: "https://x.com/rival" },
      });

      for (const _call of ["first", "again"]) {
        await updateTracking({ add_competitors: ["rival.example"] });
      }

      const { competitors } = await storedProduct();
      expect(competitors).toEqual([
        { ...known, domain, linkedinUrl: companyPage("Rival"), xHandle: "rival" },
      ]);
      await expect(liveFingerprints()).resolves.toEqual(searches);
    },
  );

  it.each<{ found: string; searches: string[]; skipped: object[]; socials: BrandAnswer }>([
    {
      found: "only an X profile",
      socials: { x: "https://x.com/rival" },
      searches: ["x:engaging:rival.example @rival"],
      skipped: [{ item: "rival.example", reason: "linkedin_page_not_found" }],
    },
    {
      found: "only a LinkedIn page",
      socials: { linkedin: companyPage("Rival") },
      searches: ["linkedin:engaging:rival.example"],
      skipped: [],
    },
    {
      found: "both",
      socials: { linkedin: companyPage("Rival"), x: "https://x.com/rival" },
      searches: ["linkedin:engaging:rival.example", "x:engaging:rival.example @rival"],
      skipped: [],
    },
  ])(
    "watches a competitor with $found, until it is removed",
    async ({ searches, skipped, socials }) => {
      answerBrands({ "rival.example": socials });

      await expect(updateTracking({ add_competitors: ["rival.example"] })).resolves.toMatchObject({
        watching: { competitors: [{ domain: "rival.example", watched: true }] },
        skipped,
      });
      await expect(liveFingerprints()).resolves.toEqual(searches);

      await updateTracking({ remove_competitors: ["rival.example"] });
      await expect(liveFingerprints()).resolves.toEqual([]);
    },
  );

  it.each<{ brand: BrandAnswer; found: string }>([
    { found: "nothing", brand: {} },
    { found: "no such website", brand: vendorFailure(httpStatus.NOT_FOUND, "WEBSITE_NOT_FOUND") },
    {
      found: "a failure",
      brand: vendorFailure(httpStatus.SERVICE_UNAVAILABLE, "INTERNAL_ERROR"),
    },
    {
      found: "another page and handle",
      brand: { linkedin: companyPage("Other"), x: "https://x.com/other" },
    },
  ])(
    "keeps what it knew of a competitor when looking it up again finds $found",
    async ({ brand }) => {
      const pageless = competitor("Rival", null, "rival");
      const handleless = competitor("Twin", companyPage("Twin"));
      await watchCompetitors(pageless, handleless);
      const before = await liveFingerprints();
      const lookups = answerBrands({ "rival.example": brand, "twin.example": brand });

      await updateTracking({ add_competitors: ["rival.example", "twin.example"] });

      expect(lookups.toSorted()).toEqual(["rival.example", "twin.example"]);
      const [rival, twin] = (await storedProduct()).competitors;
      expect(rival).toMatchObject({ name: "Rival", xHandle: "rival" });
      expect(twin).toMatchObject({ name: "Twin", linkedinUrl: companyPage("Twin") });
      await expect(liveFingerprints()).resolves.toEqual(expect.arrayContaining(before));
    },
  );

  it("looks up a known competitor only while its page or X handle is missing, and never stores it twice", async () => {
    await watchCompetitors(
      competitor("Rival", companyPage("Rival"), "rival"),
      competitor("Twin", null),
    );
    const [rival] = await repositories.productQuery.listByProductId(product.id);
    await repositories.productQuery.drop({
      now: new Date(),
      productId: product.id,
      queryId: rival?.queryId ?? "",
    });
    const lookups = answerBrands({
      "twin.example": async () => ({
        name: "Another name",
        socials: { linkedin: companyPage("Twin"), x: "https://x.com/twin" },
      }),
    });

    for (const _call of ["first", "again"]) {
      await expect(
        updateTracking({ add_competitors: ["rival.example", "twin.example", "www.twin.example"] }),
      ).resolves.toMatchObject({ skipped: [] });
    }

    await expect(storedProduct()).resolves.toMatchObject({
      competitors: [
        competitor("Rival", companyPage("Rival"), "rival"),
        competitor("Twin", companyPage("Twin"), "twin"),
      ],
    });
    await expect(liveFingerprints()).resolves.toEqual([
      "linkedin:engaging:rival.example",
      "linkedin:engaging:twin.example",
      "x:engaging:rival.example @rival",
      "x:engaging:twin.example @twin",
    ]);
    expect(lookups).toEqual(["twin.example"]);
  });

  it("keeps what another call changed while the lookup ran", async () => {
    await watchCompetitors(competitor("Rival"));
    answerBrands({
      "slow.example": async () => {
        await updateTracking({ add_competitors: ["twin.example"], remove_competitors: ["Rival"] });
        return { name: "Slow", socials: { linkedin: companyPage("Slow") } };
      },
      "twin.example": { linkedin: companyPage("Twin") },
    });

    await updateTracking({ add_competitors: ["slow.example"] });

    await expect(watching()).resolves.toMatchObject({
      competitors: [
        { domain: "twin.example", watched: true },
        { domain: "slow.example", watched: true },
      ],
    });
  });

  it("keeps a competitor removed that another call removed at the same moment", async () => {
    await watchCompetitors(competitor("Rival"), competitor("Twin"));
    const { productQuery } = repositories;
    const drop = productQuery.drop.bind(productQuery);
    vi.spyOn(productQuery, "drop").mockImplementationOnce(async (...input) => {
      await updateTracking({ remove_competitors: ["Twin"] });
      return drop(...input);
    });

    await updateTracking({ remove_competitors: ["Rival"] });

    await expect(watching()).resolves.toMatchObject({ competitors: [] });
    await expect(prisma.productQuery.count({ where: { droppedAt: null } })).resolves.toBe(0);
  });

  it("keeps a competitor that another call added at the same moment, and gives up when it never fits", async () => {
    answerBrands({
      "slow.example": { linkedin: companyPage("Slow") },
      "twin.example": { linkedin: companyPage("Twin") },
    });
    const update = repositories.product.updateIfUnchanged.bind(repositories.product);
    const write = vi.spyOn(repositories.product, "updateIfUnchanged");
    write.mockImplementationOnce(async (...input) => {
      await updateTracking({ add_competitors: ["twin.example"] });
      return update(...input);
    });

    await updateTracking({ add_competitors: ["slow.example"] });

    await expect(watching()).resolves.toMatchObject({
      competitors: [
        { domain: "twin.example", watched: true },
        { domain: "slow.example", watched: true },
      ],
    });

    const before = await storedProduct();
    write.mockClear();
    write.mockResolvedValue(null);
    await expect(updateTracking({ remove_competitors: ["twin.example"] })).rejects.toThrow(
      "kept changing",
    );
    expect(write).toHaveBeenCalledTimes(10);
    await expect(storedProduct()).resolves.toEqual(before);
  });

  it("holds at most 6 competitors, after removals made room", async () => {
    const six = ["One", "Two", "Three", "Four", "Five", "Six"].map((name) =>
      competitor(name, null),
    );
    await watchCompetitors(...six);
    const lookups = answerBrands({
      "seven.example": { linkedin: companyPage("Seven") },
      "eight.example": { linkedin: companyPage("Eight") },
    });

    await expect(updateTracking({ add_competitors: ["seven.example"] })).resolves.toMatchObject({
      skipped: [{ item: "seven.example", reason: "limit_reached" }],
    });
    expect(lookups).toEqual([]);

    await expect(
      updateTracking({
        add_competitors: ["unknown.example", "seven.example", "eight.example"],
        remove_competitors: ["one"],
      }),
    ).resolves.toMatchObject({
      skipped: [
        { item: "unknown.example", reason: "website_not_found" },
        { item: "eight.example", reason: "limit_reached" },
      ],
    });
    await expect(storedProduct()).resolves.toMatchObject({
      competitors: [...six.slice(1), { domain: "seven.example" }],
    });
  });
});

describe("what update_tracking could not do on D1 (integration)", () => {
  it("lists every reason, and still does the rest", async () => {
    answerBrands({
      "broken.example": vendorFailure(httpStatus.SERVICE_UNAVAILABLE, "INTERNAL_ERROR"),
      "pageless.example": {},
    });
    const long = "one two three four five six seven eight nine";

    const first = await updateTracking({
      add_phrases: [" ?! ", long, "who chases invoices"],
      remove_phrases: ["never watched", "?!"],
      add_competitors: ["crm.internal", "https://www.acme.example/", "pageless.example"],
      remove_competitors: ["Nobody"],
    });
    const second = await updateTracking({
      add_competitors: ["unknown.example", "broken.example", "not a website"],
    });

    expect(first.skipped).toEqual([
      { item: "never watched", reason: "not_tracked" },
      { item: "?!", reason: "not_tracked" },
      { item: "Nobody", reason: "not_tracked" },
      { item: " ?! ", reason: "not_a_phrase" },
      { item: long, reason: "not_a_phrase" },
      { item: "crm.internal", reason: "not_a_website" },
      { item: "https://www.acme.example/", reason: "own_website" },
      { item: "pageless.example", reason: "linkedin_page_not_found" },
    ]);
    expect(second.skipped).toEqual([
      { item: "not a website", reason: "not_a_website" },
      { item: "unknown.example", reason: "website_not_found" },
      { item: "broken.example", reason: "linkedin_page_not_found" },
    ]);
    expect(second.next_step).toContain('"broken.example" (linkedin page not found)');
    await expect(watching()).resolves.toEqual({
      phrases: PHRASE_SOURCES.map((source) => `${source} asking: who chases invoices`),
      competitors: [
        { domain: "pageless.example", watched: false },
        { domain: "broken.example", watched: false },
      ],
    });
    expect(reportError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ code: "INTERNAL_ERROR" }),
      { extra: { phase: "profile_competitor", productId: product.id } },
    );
  });

  it("refuses a call without anything to add or remove", async () => {
    await expect(updateTracking({ add_phrases: [], remove_phrases: [] })).rejects.toMatchObject({
      code: "invalid_input",
    });
  });
});

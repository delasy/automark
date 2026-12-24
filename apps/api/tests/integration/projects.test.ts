import type { Prisma } from "@huglead/db";
import { errors, httpStatus, limits, project as projectLimits } from "@huglead/shared/constants";
import {
  ProjectListResponseSchema,
  ProjectResponseSchema,
  type ErrorResponse,
  type ProjectDto,
  type SlugAvailableResponse,
} from "@huglead/shared/dtos";
import type { CreateProjectBody, UpdateProjectBody } from "@huglead/shared/validators";
import { randomUUID } from "node:crypto";
import type { LookupAddress } from "node:dns";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sentJobs } from "../helpers/cloudflare-workers.js";
import {
  acmePage,
  acmeProfile,
  answerModel,
  answerScrape,
  deliverBuildJobs,
  whileNextProductIsAdded,
  whileNextProductIsChanged,
} from "../helpers/engine-profile.js";
import { resetEngine } from "../helpers/engine-source.js";
import { installFetchRoutes } from "../helpers/fetch-routes.js";
import { sessionClient, type SessionTestUser } from "../helpers/session-client.js";
import {
  endPlan,
  removeSeededTeams,
  seedPaidTeam,
  seedUser,
  type TeamRoster,
} from "../helpers/team-roster.js";

const { mockGetSession, mockLookup } = vi.hoisted(() => {
  process.env.CONTEXT_DEV_API_KEY = "context-test-key";
  process.env.OPENROUTER_API_KEY = "openrouter-test-key";

  return {
    mockGetSession: vi.fn<() => Promise<unknown>>(),
    mockLookup: vi.fn<(hostname: string) => Promise<LookupAddress[]>>(),
  };
});

vi.mock("node:dns/promises", () => ({ lookup: mockLookup }));
vi.mock("../../src/lib/auth.js", () => ({
  auth: {
    api: { getSession: async () => ({ headers: new Headers(), response: await mockGetSession() }) },
    handler: vi.fn(),
  },
}));

const { app } = await import("../../src/app.js");
const { prisma, repositories } = await import("@huglead/db");
const { setProductTool } = await import("../../src/engine/tools/set-product.tool.js");

const web = sessionClient(app, mockGetSession);
const INVISIBLE = "\u200B\u202E";
const PUBLIC_ADDRESS: LookupAddress = { address: "203.0.113.10", family: 4 };
const NOT_FOUND_BODY = { success: false, message: errors.NOT_FOUND };

const RENAME: UpdateProjectBody = { name: "Renamed", website: "https://renamed.example" };
const PROJECT_REQUESTS = [
  { method: "GET", body: undefined },
  { method: "PATCH", body: RENAME },
  { method: "DELETE", body: undefined },
];

const PROTECTED_FIELDS = {
  id: randomUUID(),
  status: "paused",
  onboardingStep: "targeting",
  previewEndsAt: "2030-01-01T00:00:00.000Z",
  logoKey: "projects/other/logo.png",
  competitors: [{ name: "Rival", domain: "rival.example", linkedinUrl: null, xHandle: null }],
  icp: "Nobody",
  url: "https://other.example",
  messageMode: "fixed",
  campaignGoal: "meetings",
  tone: "bold",
  keywords: ["invoices"],
  targetTitles: ["Owner"],
  createdAt: "2020-01-01T00:00:00.000Z",
};

const WRITTEN_PROFILE = {
  offer: acmeProfile.offer,
  icp: acmeProfile.ideal_customer,
  voice: acmeProfile.voice,
  painPoints: acmeProfile.pain_points,
  exclusions: [],
};

type ProjectColumns = Partial<Prisma.ProductUncheckedCreateInput>;

let team: TeamRoster;
let stranger: TeamRoster;

async function seedProject(
  { teamId }: Pick<TeamRoster, "teamId"> = team,
  columns: ProjectColumns = {},
): Promise<string> {
  const id = randomUUID();

  await prisma.product.create({
    data: {
      id,
      teamId,
      url: `https://${id}.example`,
      slug: `project-${id}`,
      name: "Acme",
      description: "Reminds late payers",
      offer: "Chases invoices",
      icp: "Small studios",
      voice: "Warm",
      competitors: [],
      painPoints: ["clients pay late"],
      exclusions: ["agencies"],
      industry: "Software",
      keyFeatures: ["reminders"],
      socialProof: ["500 studios"],
      status: "ready",
      ...columns,
    },
  });

  return id;
}

async function stored(id: string) {
  return prisma.product.findUniqueOrThrow({ where: { id } });
}

async function allStored() {
  return prisma.product.findMany({ orderBy: { id: "asc" } });
}

async function create(
  body: Partial<CreateProjectBody> & Record<string, unknown> = {},
  user: SessionTestUser = team.owner,
): Promise<Response> {
  return web(user, "POST", "/projects", { teamId: team.teamId, name: "Acme", ...body });
}

async function update(id: string, body: object, user = team.owner): Promise<Response> {
  return web(user, "PATCH", `/projects/${id}`, body);
}

async function projectOf(res: Response): Promise<ProjectDto> {
  return ProjectResponseSchema.parse(await res.json()).data;
}

async function listed(user: SessionTestUser): Promise<ProjectDto[]> {
  const res = await web(user, "GET", "/projects");

  expect(res.status).toBe(httpStatus.OK);
  return ProjectListResponseSchema.parse(await res.json()).data;
}

async function slugCheck(slug: string, excludeProjectId?: string, user = team.owner) {
  const query = new URLSearchParams({
    slug,
    ...(excludeProjectId === undefined ? {} : { excludeProjectId }),
  });
  const res = await web(user, "GET", `/projects/slug-available?${query.toString()}`);

  expect(res.status).toBe(httpStatus.OK);
  return ((await res.json()) as SlugAvailableResponse).data;
}

async function expectError(res: Response, status: number, message: string): Promise<void> {
  expect({ status: res.status, message: ((await res.json()) as ErrorResponse).message }).toEqual({
    status,
    message,
  });
}

beforeEach(async () => {
  mockLookup.mockReset().mockResolvedValue([PUBLIC_ADDRESS]);
  installFetchRoutes();
  await resetEngine();
  team = await seedPaidTeam();
  stranger = await seedPaidTeam();
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await removeSeededTeams();
});

afterAll(async () => {
  await resetEngine();
  await prisma.$disconnect();
});

describe("who may do what with a project (integration)", () => {
  const refused = {
    member: [httpStatus.FORBIDDEN, errors.FORBIDDEN],
    unpaid: [httpStatus.PAYMENT_REQUIRED, errors.TEAM_ACCESS_RESTRICTED],
  } as const;

  it.each([
    { caller: "owner", isPaid: true, read: null, write: null, remove: null },
    { caller: "admin", isPaid: true, read: null, write: null, remove: refused.member },
    { caller: "member", isPaid: true, read: null, write: refused.member, remove: refused.member },
    { caller: "owner", isPaid: false, read: null, write: null, remove: null },
    {
      caller: "admin",
      isPaid: false,
      read: refused.unpaid,
      write: refused.unpaid,
      remove: refused.unpaid,
    },
    {
      caller: "member",
      isPaid: false,
      read: refused.unpaid,
      write: refused.unpaid,
      remove: refused.unpaid,
    },
  ] as const)(
    "lets the $caller of an account that is paid ($isPaid) do only what the role allows",
    async ({ caller, isPaid, read, remove, write }) => {
      const id = await seedProject();
      const user = team[caller];

      if (!isPaid) {
        await endPlan(team);
      }

      const attempts = [
        { refusal: read, status: httpStatus.OK, send: () => web(user, "GET", `/projects/${id}`) },
        { refusal: write, status: httpStatus.CREATED, send: () => create({}, user) },
        { refusal: write, status: httpStatus.OK, send: () => update(id, RENAME, user) },
        {
          refusal: remove,
          status: httpStatus.OK,
          send: () => web(user, "DELETE", `/projects/${id}`),
        },
      ];

      for (const { refusal, send, status } of attempts) {
        const before = await allStored();
        const res = await send();

        if (refusal === null) {
          expect(res.status).toBe(status);
        } else {
          await expectError(res, refusal[0], refusal[1]);
          await expect(allStored()).resolves.toEqual(before);
        }
      }
    },
  );

  it.each(PROJECT_REQUESTS)(
    "answers $method for another account's project as for a missing one, and changes nothing",
    async ({ body, method }) => {
      const id = await seedProject();
      const before = await allStored();

      for (const user of [stranger.owner, stranger.admin, stranger.member, await seedUser()]) {
        const foreign = await web(user, method, `/projects/${id}`, body);
        const missing = await web(user, method, `/projects/${randomUUID()}`, body);

        expect([foreign.status, missing.status]).toEqual([
          httpStatus.NOT_FOUND,
          httpStatus.NOT_FOUND,
        ]);
        const answers = [await foreign.json(), await missing.json()];
        expect(answers).toEqual([NOT_FOUND_BODY, NOT_FOUND_BODY]);
      }

      await expect(allStored()).resolves.toEqual(before);
      expect(mockLookup).not.toHaveBeenCalled();
    },
  );

  it("answers a creation in another account as in a missing one, and creates nothing", async () => {
    await seedProject();
    const before = await allStored();

    for (const user of [stranger.owner, stranger.member]) {
      const foreign = await create({ website: "acme.example" }, user);
      const missing = await create({ website: "acme.example", teamId: randomUUID() }, user);

      expect([foreign.status, missing.status]).toEqual([
        httpStatus.NOT_FOUND,
        httpStatus.NOT_FOUND,
      ]);
      const answers = [await foreign.json(), await missing.json()];
      expect(answers).toEqual([NOT_FOUND_BODY, NOT_FOUND_BODY]);
    }

    await expect(allStored()).resolves.toEqual(before);
    expect(mockLookup).not.toHaveBeenCalled();
  });

  it("does not let a team id sent next to another account's project open it", async () => {
    const id = await seedProject();
    const before = await allStored();

    const res = await update(id, { ...RENAME, teamId: stranger.teamId }, stranger.owner);

    await expectError(res, httpStatus.NOT_FOUND, errors.NOT_FOUND);
    await expect(allStored()).resolves.toEqual(before);
  });

  it("closes a project to everyone once its account is deleted", async () => {
    const id = await seedProject();
    await prisma.team.update({ where: { id: team.teamId }, data: { deletedAt: new Date() } });

    for (const { body, method } of PROJECT_REQUESTS) {
      const res = await web(team.owner, method, `/projects/${id}`, body);
      await expectError(res, httpStatus.NOT_FOUND, errors.NOT_FOUND);
    }

    await expect(stored(id)).resolves.toMatchObject({ name: "Acme" });
  });
});

describe("GET /api/projects (integration)", () => {
  it("lists every project the caller can open with their role, by account and oldest first", async () => {
    const user = team.member;
    const [administered, unpaidOwned, unpaidJoined] = [
      await seedPaidTeam(),
      await seedPaidTeam(),
      await seedPaidTeam(),
    ];
    await prisma.teamMember.createMany({
      data: [
        { teamId: administered.teamId, userId: user.id, role: "admin" },
        { teamId: unpaidOwned.teamId, userId: user.id, role: "owner" },
        { teamId: unpaidJoined.teamId, userId: user.id, role: "admin" },
      ],
    });
    await endPlan(unpaidOwned);
    await endPlan(unpaidJoined);
    const newer = await seedProject(team, { createdAt: new Date("2026-03-01T00:00:00Z") });
    const inOther = await seedProject(administered, {
      createdAt: new Date("2026-02-01T00:00:00Z"),
    });
    const older = await seedProject(team, { createdAt: new Date("2026-01-01T00:00:00Z") });
    const inUnpaid = await seedProject(unpaidOwned);
    const closed = [await seedProject(unpaidJoined), await seedProject(stranger)];

    const projects = await listed(user);

    const ofTeam = (teamId: string) =>
      projects
        .filter((project) => project.teamId === teamId)
        .map(({ id, viewerRole }) => [id, viewerRole]);
    expect(projects).toHaveLength(4);
    expect(ofTeam(team.teamId)).toEqual([
      [older, "member"],
      [newer, "member"],
    ]);
    expect(ofTeam(administered.teamId)).toEqual([[inOther, "admin"]]);
    expect(ofTeam(unpaidOwned.teamId)).toEqual([[inUnpaid, "owner"]]);
    const positions = projects.map(({ teamId }) => teamId);
    expect(positions.lastIndexOf(team.teamId) - positions.indexOf(team.teamId)).toBe(1);

    for (const project of projects) {
      const res = await web(user, "GET", `/projects/${project.id}`);
      await expect(projectOf(res)).resolves.toEqual(project);
    }

    for (const id of closed) {
      expect((await web(user, "GET", `/projects/${id}`)).status).not.toBe(httpStatus.OK);
    }
  });

  it("answers an empty list to someone without a project", async () => {
    await seedProject(stranger);

    await expect(listed(team.owner)).resolves.toEqual([]);
    await expect(listed(await seedUser())).resolves.toEqual([]);
  });
});

describe("GET /api/projects/{projectId} (integration)", () => {
  it("answers exactly the public fields, with the id as the slug of a project without one", async () => {
    const competitor = {
      name: "Rival",
      domain: "rival.example",
      linkedinUrl: "https://linkedin.com/company/rival",
      xHandle: "rival",
    };
    const id = await seedProject(team, {
      url: null,
      slug: null,
      logoKey: "projects/logo.png",
      competitors: [competitor],
      onboardingStep: "targeting",
    });
    const { createdAt } = await stored(id);

    const res = await web(team.member, "GET", `/projects/${id}`);

    expect(res.status).toBe(httpStatus.OK);
    expect(await res.json()).toEqual({
      success: true,
      data: {
        id,
        teamId: team.teamId,
        viewerRole: "member",
        slug: id,
        name: "Acme",
        logoUrl: null,
        website: null,
        status: "ready",
        description: "Reminds late payers",
        offer: "Chases invoices",
        idealCustomer: "Small studios",
        voice: "Warm",
        painPoints: ["clients pay late"],
        exclusions: ["agencies"],
        competitors: [competitor],
        industry: "Software",
        keyFeatures: ["reminders"],
        socialProof: ["500 studios"],
        createdAt: createdAt.toISOString(),
      },
    });
  });
});

describe("POST /api/projects (integration)", () => {
  it("creates a project from a name alone, and starts nothing", async () => {
    const res = await create({ name: ` Café${INVISIBLE} Zoë ` }, team.admin);

    expect(res.status).toBe(httpStatus.CREATED);
    const project = await projectOf(res);
    expect(project).toMatchObject({
      teamId: team.teamId,
      viewerRole: "admin",
      slug: "cafe-zoe",
      name: "Café Zoë",
      website: null,
      status: "needs_description",
      description: null,
      offer: "",
    });
    await expect(listed(team.member)).resolves.toEqual([{ ...project, viewerRole: "member" }]);
    expect(sentJobs).toEqual([]);
    await expect(prisma.productQuery.count()).resolves.toBe(0);
    await expect(prisma.providerUsage.count()).resolves.toBe(0);
  });

  it("creates a project with a website, slug and description, which set_product then builds", async () => {
    const res = await create({
      name: "Acme Pay",
      slug: "acme-pay-app",
      website: " http://www.acme.example/app/?ref=ad ",
      description: `Reminds late ${INVISIBLE}payers`,
    });

    expect(res.status).toBe(httpStatus.CREATED);
    const project = await projectOf(res);
    expect(project).toMatchObject({
      slug: "acme-pay-app",
      name: "Acme Pay",
      website: "https://www.acme.example/app",
      description: "Reminds late payers",
      status: "needs_description",
    });
    expect(sentJobs).toEqual([]);

    const answer = await setProductTool.call(
      { teamId: team.teamId, userId: team.owner.id },
      { website: "acme.example/app" },
    );

    expect(answer).toMatchObject({ status: "working", product_id: project.id });
    expect(sentJobs).toEqual([{ type: "profile.build", productId: project.id }]);
    await expect(listed(team.owner)).resolves.toEqual([{ ...project, status: "building" }]);
  });

  it("makes another slug from the name when the plain one is taken, but refuses a chosen one", async () => {
    await seedProject(stranger, { slug: "acme" });

    await expect(projectOf(await create())).resolves.toMatchObject({
      slug: expect.stringMatching(/^acme-[0-9a-f]{8}$/),
    });

    const before = await allStored();
    for (const slug of ["acme", "ACME", "settings"]) {
      await expectError(await create({ slug }), httpStatus.CONFLICT, errors.PROJECT_SLUG_TAKEN);
    }
    await expect(allStored()).resolves.toEqual(before);
  });

  it("refuses a chosen slug that another project gets first", async () => {
    whileNextProductIsAdded(() => seedProject(stranger, { slug: "acme" }));

    await expectError(
      await create({ slug: "acme" }),
      httpStatus.CONFLICT,
      errors.PROJECT_SLUG_TAKEN,
    );

    await expect(listed(team.owner)).resolves.toEqual([]);
  });

  it("refuses a website that a project of the account has, but not one of another account", async () => {
    await seedProject(stranger, { url: "https://acme.example" });
    expect((await create({ website: "acme.example" })).status).toBe(httpStatus.CREATED);
    const before = await allStored();

    await expectError(
      await create({ name: "Other", website: "http://www.acme.example/" }),
      httpStatus.CONFLICT,
      errors.PROJECT_WEBSITE_TAKEN,
    );

    await expect(allStored()).resolves.toEqual(before);
  });

  it("lets only one of two requests have the last place of an account", async () => {
    for (let count = 1; count < limits.MAX_PRODUCTS_PER_TEAM; count += 1) {
      await seedProject();
    }

    const last = await Promise.all([create({ name: "One" }), create({ name: "Two" })]);

    expect(last.map(({ status }) => status).toSorted()).toEqual([
      httpStatus.CREATED,
      httpStatus.CONFLICT,
    ]);
    await expectError(
      await create({ name: "Three" }),
      httpStatus.CONFLICT,
      errors.PROJECT_LIMIT_REACHED,
    );
    await expect(listed(team.owner)).resolves.toHaveLength(limits.MAX_PRODUCTS_PER_TEAM);
  });

  it("ignores every field it does not name", async () => {
    const res = await create(PROTECTED_FIELDS);

    expect(res.status).toBe(httpStatus.CREATED);
    const { id } = await projectOf(res);
    expect(id).not.toBe(PROTECTED_FIELDS.id);
    await expect(stored(id)).resolves.toMatchObject({
      status: "needs_description",
      onboardingStep: null,
      previewEndsAt: null,
      logoKey: null,
      competitors: [],
      icp: "",
      url: null,
      messageMode: "ai",
      campaignGoal: null,
      tone: null,
      keywords: [],
      targetTitles: [],
    });
    expect((await stored(id)).createdAt.getUTCFullYear()).toBeGreaterThan(2020);
  });

  it.each([
    { given: "no name", body: { name: undefined } },
    { given: "a name without visible text", body: { name: INVISIBLE } },
    { given: "a name that is too long", body: { name: "n".repeat(81) } },
    { given: "a description that is too long", body: { description: "d".repeat(2001) } },
    { given: "a malformed slug", body: { slug: "-acme-" } },
    { given: "a team id that is no UUID", body: { teamId: "team" } },
  ])("refuses $given", async ({ body }) => {
    await expectError(await create(body), httpStatus.BAD_REQUEST, errors.INVALID_DATA);
    await expect(listed(team.owner)).resolves.toEqual([]);
  });
});

describe("the website of a project (integration)", () => {
  const privateAddress: LookupAddress = { address: "10.0.0.8", family: 4 };

  it.each([
    { given: "a private address", website: "http://10.0.0.8/admin" },
    { given: "a malformed address", website: "not a website" },
    { given: "another protocol", website: "ftp://acme.example" },
    { given: "a name of a private address", website: "intranet.acme.example" },
  ])("refuses $given on creation and on update, and stores nothing", async ({ website }) => {
    mockLookup.mockResolvedValue([PUBLIC_ADDRESS, privateAddress]);
    const id = await seedProject();
    const before = await allStored();

    for (const res of [
      await create({ website, description: "Reminds late payers" }),
      await update(id, { website, name: "Renamed" }),
    ]) {
      await expectError(res, httpStatus.BAD_REQUEST, errors.WEBSITE_NOT_PUBLIC);
    }

    await expect(allStored()).resolves.toEqual(before);
  });

  it("accepts an unknown address only with a description, stored or in the same request", async () => {
    mockLookup.mockRejectedValue(new Error("ENOTFOUND"));
    const described = await seedProject();
    const plain = await seedProject(team, { description: null });
    const before = await allStored();
    const website = "https://soon.example";

    for (const res of [
      await create({ website }),
      await update(plain, { website }),
      await update(described, { website, description: null }),
    ]) {
      await expectError(res, httpStatus.BAD_REQUEST, errors.WEBSITE_NOT_FOUND);
    }
    await expect(allStored()).resolves.toEqual(before);

    const accepted = [
      await create({ website, description: "Opens soon" }),
      await update(described, { website: "https://later.example" }),
      await update(plain, { website: "https://last.example", description: "Opens soon" }),
    ];
    expect(accepted.map(({ status }) => status)).toEqual([
      httpStatus.CREATED,
      httpStatus.OK,
      httpStatus.OK,
    ]);
  });
});

describe("PATCH /api/projects/{projectId} (integration)", () => {
  it("changes only the fields sent, cleaned, and answers with the project", async () => {
    const id = await seedProject();
    const before = await stored(id);

    const res = await update(
      id,
      { idealCustomer: ` Studios${INVISIBLE} of 2 `, painPoints: [`${INVISIBLE}ignored`] },
      team.admin,
    );

    const after = { icp: "Studios of 2", painPoints: ["ignored"] };
    expect(res.status).toBe(httpStatus.OK);
    await expect(projectOf(res)).resolves.toMatchObject({
      id,
      viewerRole: "admin",
      name: "Acme",
      idealCustomer: "Studios of 2",
      painPoints: ["ignored"],
    });
    await expect(stored(id)).resolves.toEqual({
      ...before,
      ...after,
      updatedAt: expect.any(Date),
    });

    const rest: UpdateProjectBody = {
      name: "Cal.com",
      slug: `renamed-${id.slice(0, 8)}`,
      website: "https://www.renamed.example/app/",
      description: "Books meetings",
      offer: "Books meetings for you",
      voice: "Calm",
      exclusions: [],
      industry: "Scheduling",
      keyFeatures: ["calendars"],
      socialProof: [],
    };
    expect((await update(id, rest)).status).toBe(httpStatus.OK);
    const { website: _website, ...columns } = rest;
    await expect(stored(id)).resolves.toEqual({
      ...before,
      ...after,
      ...columns,
      url: "https://www.renamed.example/app",
      updatedAt: expect.any(Date),
    });
    expect(sentJobs).toEqual([]);
  });

  it("clears the website, description and industry with null, and no other field", async () => {
    const id = await seedProject();
    const before = await stored(id);
    const cleared: UpdateProjectBody = { website: null, description: null, industry: null };

    const res = await update(id, cleared);

    await expect(projectOf(res)).resolves.toMatchObject(cleared);
    const after = await stored(id);
    expect(after).toEqual({
      ...before,
      url: null,
      description: null,
      industry: null,
      updatedAt: expect.any(Date),
    });

    for (const field of [
      "name",
      "slug",
      "offer",
      "idealCustomer",
      "voice",
      "painPoints",
      "exclusions",
      "keyFeatures",
      "socialProof",
    ]) {
      await expectError(
        await update(id, { [field]: null }),
        httpStatus.BAD_REQUEST,
        errors.INVALID_DATA,
      );
    }
    await expect(stored(id)).resolves.toEqual(after);
  });

  it("leaves every field it does not name as it was, and refuses a body with only those", async () => {
    const id = await seedProject();
    const before = await stored(id);
    const body = { ...PROTECTED_FIELDS, teamId: stranger.teamId };

    await expectError(await update(id, body), httpStatus.BAD_REQUEST, errors.INVALID_DATA);
    await expect(stored(id)).resolves.toEqual(before);

    expect((await update(id, { ...body, voice: "Calm" })).status).toBe(httpStatus.OK);
    await expect(stored(id)).resolves.toEqual({
      ...before,
      voice: "Calm",
      updatedAt: expect.any(Date),
    });
  });

  it.each([
    { given: "an empty offer", body: { offer: " " } },
    { given: "a list item without visible text", body: { exclusions: ["agencies", INVISIBLE] } },
    {
      given: "too many exclusions",
      body: { exclusions: Array(projectLimits.exclusions.MAX_ITEMS + 1).fill("agency") },
    },
    { given: "a key feature that is too long", body: { keyFeatures: ["f".repeat(161)] } },
    { given: "an industry that is too long", body: { industry: "i".repeat(101) } },
  ])("refuses $given", async ({ body }) => {
    const id = await seedProject();
    const before = await stored(id);

    await expectError(await update(id, body), httpStatus.BAD_REQUEST, errors.INVALID_DATA);

    await expect(stored(id)).resolves.toEqual(before);
  });

  it("refuses a change while the profile is being built, and the build still finishes", async () => {
    answerScrape(acmePage);
    answerModel({ ...acmeProfile, competitors: [] });
    const id = await seedProject(team, { status: "needs_description", offer: "" });
    const { url } = await stored(id);
    await setProductTool.call({ teamId: team.teamId, userId: team.owner.id }, { website: url });
    const before = await stored(id);
    expect(before.status).toBe("building");

    await expectError(await update(id, RENAME), httpStatus.CONFLICT, errors.PROJECT_BUILDING);

    await expect(stored(id)).resolves.toEqual(before);
    await expect(deliverBuildJobs()).resolves.toEqual(["acknowledged"]);
    await expect(stored(id)).resolves.toMatchObject({
      status: "ready",
      name: "Acme",
      offer: acmeProfile.offer,
    });
  });

  it.each<{ typed: string; changes: UpdateProjectBody; stored: ProjectColumns }>([
    {
      typed: "a whole profile",
      changes: {
        offer: "Chases invoices",
        idealCustomer: "Small studios",
        voice: "Calm",
        painPoints: ["late payers"],
        exclusions: ["agencies"],
      },
      stored: {
        offer: "Chases invoices",
        icp: "Small studios",
        voice: "Calm",
        painPoints: ["late payers"],
        exclusions: ["agencies"],
      },
    },
    {
      typed: "an ideal customer and pain points",
      changes: { idealCustomer: "Small studios", painPoints: ["late payers"] },
      stored: { ...WRITTEN_PROFILE, icp: "Small studios", painPoints: ["late payers"] },
    },
    {
      typed: "a voice and exclusions",
      changes: { voice: "Calm", exclusions: ["agencies"] },
      stored: { ...WRITTEN_PROFILE, voice: "Calm", exclusions: ["agencies"] },
    },
  ])(
    "keeps $typed when set_product then builds the project from a description",
    async ({ changes, stored: expected }) => {
      answerScrape(acmePage);
      answerModel({ ...acmeProfile, competitors: [] });
      const website = "https://acme.example";
      const { id } = await projectOf(await create({ website }));
      expect((await update(id, changes)).status).toBe(httpStatus.OK);

      await setProductTool.call(
        { teamId: team.teamId, userId: team.owner.id },
        { website, description: "Reminds late payers" },
      );
      await expect(deliverBuildJobs()).resolves.toEqual(["acknowledged"]);

      await expect(stored(id)).resolves.toMatchObject({
        ...expected,
        status: "ready",
        description: "Reminds late payers",
      });
    },
  );

  it("refuses a change when the build starts or the project is deleted just before it", async () => {
    const built = await seedProject();
    whileNextProductIsChanged(() => repositories.product.update(built, { status: "building" }));
    await expectError(await update(built, RENAME), httpStatus.CONFLICT, errors.PROJECT_BUILDING);
    await expect(stored(built)).resolves.toMatchObject({ name: "Acme", status: "building" });

    const deleted = await seedProject();
    whileNextProductIsChanged(() => repositories.product.delete(deleted));
    await expectError(await update(deleted, RENAME), httpStatus.NOT_FOUND, errors.NOT_FOUND);
  });

  it("fails when the project keeps changing or cannot be stored", async () => {
    const id = await seedProject();
    const before = await stored(id);
    const write = vi.spyOn(repositories.product, "updateIfUnchanged");

    write.mockRejectedValueOnce(new Error("D1 lost"));
    await expectError(
      await update(id, { slug: "acme-free" }),
      httpStatus.INTERNAL_SERVER_ERROR,
      errors.INTERNAL_SERVER_ERROR,
    );
    write.mockResolvedValue(null);
    await expectError(
      await update(id, RENAME),
      httpStatus.INTERNAL_SERVER_ERROR,
      errors.INTERNAL_SERVER_ERROR,
    );

    await expect(stored(id)).resolves.toEqual(before);
  });

  it("refuses a taken or reserved slug, also one taken at the same moment, and keeps its own", async () => {
    await seedProject(stranger, { slug: "acme" });
    const id = await seedProject(team, { slug: "ledger" });
    const before = await stored(id);

    for (const slug of ["acme", "settings"]) {
      await expectError(await update(id, { slug }), httpStatus.CONFLICT, errors.PROJECT_SLUG_TAKEN);
    }
    whileNextProductIsChanged(() => seedProject(stranger, { slug: "acme-next" }));
    await expectError(
      await update(id, { slug: "acme-next" }),
      httpStatus.CONFLICT,
      errors.PROJECT_SLUG_TAKEN,
    );
    await expect(stored(id)).resolves.toEqual(before);

    const res = await update(id, { slug: "ledger" });
    await expect(projectOf(res)).resolves.toMatchObject({ slug: "ledger" });
  });

  it("refuses the website of another project of the account, but not its own", async () => {
    await seedProject(team, { url: "https://acme.example" });
    await seedProject(stranger, { url: "https://free.example" });
    const id = await seedProject(team, { url: "https://ledger.example" });
    const before = await stored(id);

    await expectError(
      await update(id, { website: "www.acme.example" }),
      httpStatus.CONFLICT,
      errors.PROJECT_WEBSITE_TAKEN,
    );
    await expect(stored(id)).resolves.toEqual(before);

    for (const website of ["https://www.ledger.example", "https://free.example"]) {
      await expect(projectOf(await update(id, { website }))).resolves.toMatchObject({ website });
    }
  });

  it("moves a name that is still the host name along with the website, and no typed name", async () => {
    const id = await seedProject(team, { name: "old.example", url: "https://www.old.example/app" });
    const rename = async (body: UpdateProjectBody) =>
      (await projectOf(await update(id, body))).name;

    await expect(rename({ website: "https://www.new.example" })).resolves.toBe("new.example");
    await expect(rename({ website: "https://next.example", name: "Ledger" })).resolves.toBe(
      "Ledger",
    );
    await expect(rename({ website: "https://last.example" })).resolves.toBe("Ledger");
  });

  it("keeps a name typed at the same moment as the website changes", async () => {
    const id = await seedProject(team, { name: "old.example", url: "https://old.example" });
    whileNextProductIsChanged(() => repositories.product.update(id, { name: "Ledger" }));

    const res = await update(id, { website: "https://new.example" });

    await expect(projectOf(res)).resolves.toMatchObject({
      name: "Ledger",
      website: "https://new.example",
    });
  });
});

describe("GET /api/projects/slug-available (integration)", () => {
  it("says whether a slug is free, taken, reserved or invalid", async () => {
    await seedProject(stranger, { slug: "acme" });
    const id = await seedProject(team, { slug: "ledger" });

    await expect(slugCheck("free-slug")).resolves.toEqual({ available: true });
    await expect(slugCheck("acme")).resolves.toEqual({ available: false, reason: "taken" });
    await expect(slugCheck("projects")).resolves.toEqual({ available: false, reason: "reserved" });
    await expect(slugCheck("ab")).resolves.toEqual({ available: false, reason: "invalid" });
    await expect(slugCheck("ledger")).resolves.toEqual({ available: false, reason: "taken" });
    await expect(slugCheck("ledger", id, team.member)).resolves.toEqual({ available: true });
  });

  it("answers the same with and without a project the caller cannot open", async () => {
    const foreign = await seedProject(stranger, { slug: "acme" });
    const unpaid = await seedPaidTeam();
    const closed = await seedProject(unpaid, { slug: "ledger" });
    await endPlan(unpaid);

    for (const { projectId, user } of [
      { projectId: foreign, user: team.owner },
      { projectId: closed, user: unpaid.admin },
      { projectId: randomUUID(), user: team.owner },
    ]) {
      for (const slug of ["acme", "ledger", "free-slug", "settings", "ab"]) {
        await expect(slugCheck(slug, projectId, user)).resolves.toEqual(
          await slugCheck(slug, undefined, user),
        );
      }
    }
  });

  it("fails instead of ignoring a project whose access could not be checked", async () => {
    const id = await seedProject(team, { slug: "ledger" });
    vi.spyOn(repositories.product, "findById").mockRejectedValueOnce(new Error("D1 lost"));

    const res = await web(
      team.owner,
      "GET",
      `/projects/slug-available?slug=ledger&excludeProjectId=${id}`,
    );

    expect(res.status).toBe(httpStatus.INTERNAL_SERVER_ERROR);
  });
});

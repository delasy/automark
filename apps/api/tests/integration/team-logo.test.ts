import { avatarLimits, errors, httpStatus } from "@huglead/shared/constants";
import {
  AvatarPresignResponseSchema,
  LastTeamResponseSchema,
  TeamListResponseSchema,
  TeamLogoResponseSchema,
  TeamResponseSchema,
  type ErrorResponse,
} from "@huglead/shared/dtos";
import type {
  AvatarConfirmBody,
  AvatarPresignBody,
  UpdateTeamBody,
} from "@huglead/shared/validators";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sessionClient, type SessionTestUser } from "../helpers/session-client.js";
import {
  endPlan,
  removeSeededTeams,
  seedPaidTeam,
  seedUser,
  type TeamRoster,
} from "../helpers/team-roster.js";

const { mockGetSession, mockReportError } = vi.hoisted(() => ({
  mockGetSession: vi.fn<() => Promise<unknown>>(),
  mockReportError: vi.fn(),
}));

vi.mock("../../src/lib/auth.js", () => ({
  auth: {
    api: { getSession: async () => ({ headers: new Headers(), response: await mockGetSession() }) },
    handler: vi.fn(),
  },
}));
vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: mockReportError,
}));

const { app } = await import("../../src/app.js");
const { prisma } = await import("@huglead/db");
const { publicImageUrl } = await import("../../src/services/public-images.service.js");
const { storageService } = await import("../../src/services/storage.service.js");

const web = sessionClient(app, mockGetSession);
const sign = vi.spyOn(storageService, "presignPublicPut");
const head = vi.spyOn(storageService, "publicObjectHead");
const remove = vi.spyOn(storageService, "deletePublicObject");

const UPLOAD_URL = "https://r2.example/signed-url";
const STORED_PNG = { contentLength: 1024, contentType: "image/png" };
const NOT_FOUND_BODY = { success: false, message: errors.NOT_FOUND };
const PRESIGN: AvatarPresignBody = {
  filename: "logo.png",
  mediaType: "image/png",
  sizeBytes: 1024,
};

let team: TeamRoster;
let stranger: TeamRoster;

function logoKey(teamId: string, name: string = randomUUID()): string {
  return `logos/${teamId}/${name}.png`;
}

function confirmBody(key: string): AvatarConfirmBody {
  return { publicUrl: publicImageUrl(key) };
}

function logoRequests(teamId: string) {
  return [
    { method: "POST", path: "/logo/presign", body: PRESIGN, status: httpStatus.CREATED },
    { method: "POST", path: "/logo", body: confirmBody(logoKey(teamId)), status: httpStatus.OK },
    { method: "DELETE", path: "/logo", body: undefined, status: httpStatus.OK },
  ];
}

async function confirm(key: string, user = team.owner, teamId = team.teamId): Promise<Response> {
  return web(user, "POST", `/teams/${teamId}/logo`, confirmBody(key));
}

async function setLogo({ teamId }: TeamRoster): Promise<string> {
  const key = logoKey(teamId);
  await prisma.team.update({ where: { id: teamId }, data: { logoKey: key } });
  return key;
}

async function allStored() {
  return prisma.team.findMany({
    where: { id: { in: [team.teamId, stranger.teamId] } },
    orderBy: { id: "asc" },
  });
}

async function storedLogo(): Promise<string | null> {
  return (await prisma.team.findUniqueOrThrow({ where: { id: team.teamId } })).logoKey;
}

async function logoUrlOf(res: Response): Promise<string | null> {
  expect(res.status).toBe(httpStatus.OK);
  return TeamLogoResponseSchema.parse(await res.json()).data.logoUrl;
}

async function expectError(res: Response, status: number, message: string): Promise<void> {
  expect({ status: res.status, message: ((await res.json()) as ErrorResponse).message }).toEqual({
    status,
    message,
  });
}

function expectStorageUntouched(): void {
  expect(sign).not.toHaveBeenCalled();
  expect(head).not.toHaveBeenCalled();
  expect(remove).not.toHaveBeenCalled();
}

beforeEach(async () => {
  mockReportError.mockReset();
  sign.mockReset().mockResolvedValue(UPLOAD_URL);
  head.mockReset().mockResolvedValue(STORED_PNG);
  remove.mockReset().mockResolvedValue(undefined);
  [team, stranger] = await Promise.all([seedPaidTeam(), seedPaidTeam()]);
});

afterEach(removeSeededTeams);

afterAll(async () => {
  await prisma.$disconnect();
});

describe("who may change the logo of a team (integration)", () => {
  const forbidden = [httpStatus.FORBIDDEN, errors.FORBIDDEN] as const;
  const unpaid = [httpStatus.PAYMENT_REQUIRED, errors.TEAM_ACCESS_RESTRICTED] as const;

  it.each([
    { caller: "owner", isPaid: true, refusal: null },
    { caller: "admin", isPaid: true, refusal: null },
    { caller: "member", isPaid: true, refusal: forbidden },
    { caller: "owner", isPaid: false, refusal: null },
    { caller: "admin", isPaid: false, refusal: unpaid },
    { caller: "member", isPaid: false, refusal: unpaid },
  ] as const)(
    "lets the $caller of a team that is paid ($isPaid) do only what the role allows",
    async ({ caller, isPaid, refusal }) => {
      await setLogo(team);

      if (!isPaid) {
        await endPlan(team);
      }

      const before = await allStored();

      for (const { body, method, path, status } of logoRequests(team.teamId)) {
        const res = await web(team[caller], method, `/teams/${team.teamId}${path}`, body);

        if (refusal === null) {
          expect(res.status).toBe(status);
        } else {
          await expectError(res, refusal[0], refusal[1]);
        }
      }

      if (refusal === null) {
        await expect(storedLogo()).resolves.toBeNull();
      } else {
        expectStorageUntouched();
        await expect(allStored()).resolves.toEqual(before);
      }
    },
  );

  it("answers for another team exactly as for a missing one, and touches nothing", async () => {
    await Promise.all([setLogo(team), setLogo(stranger)]);
    const before = await allStored();

    for (const user of [stranger.owner, stranger.admin, stranger.member, await seedUser()]) {
      for (const { body, method, path } of logoRequests(team.teamId)) {
        const foreign = await web(user, method, `/teams/${team.teamId}${path}`, body);
        const missing = await web(user, method, `/teams/${randomUUID()}${path}`, body);

        expect([foreign.status, missing.status]).toEqual([
          httpStatus.NOT_FOUND,
          httpStatus.NOT_FOUND,
        ]);
        const answers = [await foreign.json(), await missing.json()];
        expect(answers).toEqual([NOT_FOUND_BODY, NOT_FOUND_BODY]);
      }
    }

    expectStorageUntouched();
    await expect(allStored()).resolves.toEqual(before);
  });

  it("answers a signed-out caller with 401, and touches nothing", async () => {
    await setLogo(team);
    const before = await allStored();
    mockGetSession.mockResolvedValue(null);

    for (const { body, method, path } of logoRequests(team.teamId)) {
      const res = await app.request(`/api/teams/${team.teamId}${path}`, {
        method,
        headers: { "content-type": "application/json" },
        body: body && JSON.stringify(body),
      });

      await expectError(res, httpStatus.UNAUTHORIZED, errors.UNAUTHORIZED);
    }

    expectStorageUntouched();
    await expect(allStored()).resolves.toEqual(before);
  });
});

describe("POST /api/teams/{teamId}/logo/presign (integration)", () => {
  it("signs an upload to a new file in the team's folder", async () => {
    const res = await web(team.admin, "POST", `/teams/${team.teamId}/logo/presign`, PRESIGN);

    expect(res.status).toBe(httpStatus.CREATED);
    const { data } = AvatarPresignResponseSchema.parse(await res.json());
    const [signed] = sign.mock.calls[0] ?? [];
    expect(signed).toEqual({
      key: expect.stringMatching(new RegExp(`^logos/${team.teamId}/[0-9a-f-]{36}\\.png$`, "u")),
      contentType: "image/png",
      contentLength: 1024,
      ttlSeconds: avatarLimits.SIGNED_PUT_TTL_SECONDS,
    });
    expect(data).toEqual({ uploadUrl: UPLOAD_URL, publicUrl: publicImageUrl(signed?.key ?? "") });
    await expect(storedLogo()).resolves.toBeNull();
  });

  it.each([{ mediaType: "image/gif" }, { sizeBytes: avatarLimits.MAX_BYTES + 1 }])(
    "signs nothing for %o",
    async (refused) => {
      const res = await web(team.owner, "POST", `/teams/${team.teamId}/logo/presign`, {
        ...PRESIGN,
        ...refused,
      });

      await expectError(res, httpStatus.BAD_REQUEST, errors.INVALID_DATA);
      expectStorageUntouched();
    },
  );
});

describe("POST /api/teams/{teamId}/logo (integration)", () => {
  it("replaces the logo and deletes the file of the one before, but never the current one", async () => {
    const [first, second] = [logoKey(team.teamId), logoKey(team.teamId)];

    await expect(logoUrlOf(await confirm(first))).resolves.toBe(publicImageUrl(first));
    await expect(storedLogo()).resolves.toBe(first);
    expect(remove).not.toHaveBeenCalled();

    for (let attempt = 0; attempt < 2; attempt += 1) {
      await expect(logoUrlOf(await confirm(second))).resolves.toBe(publicImageUrl(second));
      await expect(storedLogo()).resolves.toBe(second);
      expect(remove.mock.calls).toEqual([[first]]);
    }
  });

  it("refuses the file of another team, even to an admin of both", async () => {
    const current = await setLogo(team);
    const { owner } = team;
    await prisma.teamMember.create({
      data: { teamId: stranger.teamId, userId: owner.id, role: "admin" },
    });
    const theirs = await setLogo(stranger);

    for (const key of [theirs, `logos/${team.teamId}/../${stranger.teamId}/logo.png`]) {
      await expectError(await confirm(key, owner), httpStatus.BAD_REQUEST, errors.INVALID_DATA);
    }

    expectStorageUntouched();
    await expect(storedLogo()).resolves.toBe(current);
  });

  it.each([
    { file: "missing", stored: null, isDeleted: false },
    {
      file: "too large",
      stored: { ...STORED_PNG, contentLength: avatarLimits.MAX_BYTES + 1 },
      isDeleted: true,
    },
    { file: "no image", stored: { ...STORED_PNG, contentType: "text/html" }, isDeleted: true },
  ])("answers 400 for a file that is $file, and keeps the logo", async ({ isDeleted, stored }) => {
    const current = await setLogo(team);
    const uploaded = logoKey(team.teamId);
    head.mockResolvedValue(stored);

    await expectError(await confirm(uploaded), httpStatus.BAD_REQUEST, errors.INVALID_DATA);

    expect(remove.mock.calls).toEqual(isDeleted ? [[uploaded]] : []);
    await expect(storedLogo()).resolves.toBe(current);
  });
});

describe("removing a logo (integration)", () => {
  async function removeLogo(user: SessionTestUser = team.owner): Promise<Response> {
    return web(user, "DELETE", `/teams/${team.teamId}/logo`);
  }

  async function deleteTeam(): Promise<Response> {
    await endPlan(team);
    await prisma.teamMember.create({
      data: { teamId: stranger.teamId, userId: team.owner.id, role: "member" },
    });
    return web(team.owner, "DELETE", `/teams/${team.teamId}`);
  }

  it("clears the logo before it deletes the file", async () => {
    const key = await setLogo(team);
    remove.mockImplementation(async () => {
      await expect(storedLogo()).resolves.toBeNull();
    });

    await expect(logoUrlOf(await removeLogo())).resolves.toBeNull();

    expect(remove.mock.calls).toEqual([[key]]);
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it("answers the same for a team without a logo, and deletes nothing", async () => {
    await expect(logoUrlOf(await removeLogo())).resolves.toBeNull();

    expect(remove).not.toHaveBeenCalled();
  });

  it("clears the logo and deletes its file once the team is deleted", async () => {
    const key = await setLogo(team);
    remove.mockImplementation(async () => {
      await expect(
        prisma.team.findUniqueOrThrow({ where: { id: team.teamId } }),
      ).resolves.toMatchObject({ deletedAt: expect.any(Date), logoKey: null });
    });

    expect((await deleteTeam()).status).toBe(httpStatus.OK);

    expect(remove.mock.calls).toEqual([[key]]);
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it.each([
    { change: "a second logo", act: async () => confirm(logoKey(team.teamId)) },
    { change: "a removal", act: async () => removeLogo() },
    { change: "a deleted team", act: deleteTeam },
  ])(
    "still succeeds and reports it when the storage refuses the delete of $change",
    async ({ act }) => {
      const key = await setLogo(team);
      const refusal = new Error("storage is down");
      remove.mockRejectedValue(refusal);

      expect((await act()).status).toBe(httpStatus.OK);

      await expect(storedLogo()).resolves.not.toBe(key);
      expect(mockReportError.mock.calls).toEqual([
        [refusal, { extra: { stage: "logo-delete-object", teamId: team.teamId, key } }],
      ]);
    },
  );
});

describe("the logo on team answers (integration)", () => {
  it("is in every answer that returns the team, and null for a team without one", async () => {
    const logoUrl = publicImageUrl(await setLogo(team));
    const answers = async (user: SessionTestUser) => {
      const rename: UpdateTeamBody = { name: "Renamed" };
      const listed = TeamListResponseSchema.parse(await (await web(user, "GET", "/teams")).json());
      const last = LastTeamResponseSchema.parse(
        await (await web(user, "GET", "/teams/last")).json(),
      );
      const [ensured, updated] = [
        await web(user, "POST", "/teams/ensure"),
        await web(user, "PATCH", `/teams/${listed.data[0]?.id ?? ""}`, rename),
      ];

      return [
        ...listed.data,
        last.data.team,
        TeamResponseSchema.parse(await ensured.json()).data,
        TeamResponseSchema.parse(await updated.json()).data,
      ].map((answered) => answered?.logoUrl);
    };

    await expect(answers(team.owner)).resolves.toEqual([logoUrl, logoUrl, logoUrl, logoUrl]);
    await expect(answers(stranger.owner)).resolves.toEqual([null, null, null, null]);
  });
});

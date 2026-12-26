import { avatarLimits, errors, httpStatus } from "@huglead/shared/constants";
import {
  AvatarPresignResponseSchema,
  LastOrganizationResponseSchema,
  OrganizationListResponseSchema,
  OrganizationLogoResponseSchema,
  OrganizationResponseSchema,
  type ErrorResponse,
} from "@huglead/shared/dtos";
import type {
  AvatarConfirmBody,
  AvatarPresignBody,
  UpdateOrganizationBody,
} from "@huglead/shared/validators";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import {
  endPlan,
  removeSeededOrganizations,
  seedPaidOrganization,
  seedUser,
  type OrganizationRoster,
} from "../helpers/organization-roster.js";
import { sessionClient, type SessionTestUser } from "../helpers/session-client.js";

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
const { prisma, repositories } = await import("@huglead/db");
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

let organization: OrganizationRoster;
let stranger: OrganizationRoster;

function logoKey(organizationId: string, name: string = randomUUID()): string {
  return `logos/${organizationId}/${name}.png`;
}

function confirmBody(key: string): AvatarConfirmBody {
  return { publicUrl: publicImageUrl(key) };
}

function logoRequests(organizationId: string) {
  return [
    { method: "POST", path: "/logo/presign", body: PRESIGN, status: httpStatus.CREATED },
    {
      method: "POST",
      path: "/logo",
      body: confirmBody(logoKey(organizationId)),
      status: httpStatus.OK,
    },
    { method: "DELETE", path: "/logo", body: undefined, status: httpStatus.OK },
  ];
}

async function confirm(
  key: string,
  user = organization.owner,
  organizationId = organization.organizationId,
): Promise<Response> {
  return web(user, "POST", `/organizations/${organizationId}/logo`, confirmBody(key));
}

async function setLogo({ organizationId }: OrganizationRoster): Promise<string> {
  const key = logoKey(organizationId);
  await prisma.organization.update({ where: { id: organizationId }, data: { logoKey: key } });
  return key;
}

async function allStored() {
  return prisma.organization.findMany({
    where: { id: { in: [organization.organizationId, stranger.organizationId] } },
    orderBy: { id: "asc" },
  });
}

async function storedLogo(): Promise<string | null> {
  return (
    await prisma.organization.findUniqueOrThrow({ where: { id: organization.organizationId } })
  ).logoKey;
}

async function logoUrlOf(res: Response): Promise<string | null> {
  expect(res.status).toBe(httpStatus.OK);
  return OrganizationLogoResponseSchema.parse(await res.json()).data.logoUrl;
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
  [organization, stranger] = await Promise.all([seedPaidOrganization(), seedPaidOrganization()]);
});

afterEach(removeSeededOrganizations);

afterAll(async () => {
  await prisma.$disconnect();
});

describe("who may change the logo of an organization (integration)", () => {
  const forbidden = [httpStatus.FORBIDDEN, errors.FORBIDDEN] as const;
  const unpaid = [httpStatus.PAYMENT_REQUIRED, errors.ORGANIZATION_ACCESS_RESTRICTED] as const;

  it.each([
    { caller: "owner", isPaid: true, refusal: null },
    { caller: "admin", isPaid: true, refusal: null },
    { caller: "member", isPaid: true, refusal: forbidden },
    { caller: "owner", isPaid: false, refusal: null },
    { caller: "admin", isPaid: false, refusal: unpaid },
    { caller: "member", isPaid: false, refusal: unpaid },
  ] as const)(
    "lets the $caller of an organization that is paid ($isPaid) do only what the role allows",
    async ({ caller, isPaid, refusal }) => {
      await setLogo(organization);

      if (!isPaid) {
        await endPlan(organization);
      }

      const before = await allStored();

      for (const { body, method, path, status } of logoRequests(organization.organizationId)) {
        const res = await web(
          organization[caller],
          method,
          `/organizations/${organization.organizationId}${path}`,
          body,
        );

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

  it("answers for another organization exactly as for a missing one, and touches nothing", async () => {
    await Promise.all([setLogo(organization), setLogo(stranger)]);
    const before = await allStored();

    for (const user of [stranger.owner, stranger.admin, stranger.member, await seedUser()]) {
      for (const { body, method, path } of logoRequests(organization.organizationId)) {
        const foreign = await web(
          user,
          method,
          `/organizations/${organization.organizationId}${path}`,
          body,
        );
        const missing = await web(user, method, `/organizations/${randomUUID()}${path}`, body);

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
    await setLogo(organization);
    const before = await allStored();
    mockGetSession.mockResolvedValue(null);

    for (const { body, method, path } of logoRequests(organization.organizationId)) {
      const res = await app.request(`/api/organizations/${organization.organizationId}${path}`, {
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

describe("POST /api/organizations/{organizationId}/logo/presign (integration)", () => {
  it("signs an upload to a new file in the organization's folder", async () => {
    const res = await web(
      organization.admin,
      "POST",
      `/organizations/${organization.organizationId}/logo/presign`,
      PRESIGN,
    );

    expect(res.status).toBe(httpStatus.CREATED);
    const { data } = AvatarPresignResponseSchema.parse(await res.json());
    const [signed] = sign.mock.calls[0] ?? [];
    expect(signed).toEqual({
      key: expect.stringMatching(
        new RegExp(`^logos/${organization.organizationId}/[0-9a-f-]{36}\\.png$`, "u"),
      ),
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
      const res = await web(
        organization.owner,
        "POST",
        `/organizations/${organization.organizationId}/logo/presign`,
        {
          ...PRESIGN,
          ...refused,
        },
      );

      await expectError(res, httpStatus.BAD_REQUEST, errors.INVALID_DATA);
      expectStorageUntouched();
    },
  );
});

describe("POST /api/organizations/{organizationId}/logo (integration)", () => {
  it("replaces the logo and deletes the file of the one before, but never the current one", async () => {
    const [first, second] = [
      logoKey(organization.organizationId),
      logoKey(organization.organizationId),
    ];

    await expect(logoUrlOf(await confirm(first))).resolves.toBe(publicImageUrl(first));
    await expect(storedLogo()).resolves.toBe(first);
    expect(remove).not.toHaveBeenCalled();

    for (let attempt = 0; attempt < 2; attempt += 1) {
      await expect(logoUrlOf(await confirm(second))).resolves.toBe(publicImageUrl(second));
      await expect(storedLogo()).resolves.toBe(second);
      expect(remove.mock.calls).toEqual([[first]]);
    }
  });

  it("deletes the file of a logo that another confirm stored meanwhile", async () => {
    const { organizationId } = organization;
    const first = await setLogo(organization);
    const [second, third] = [logoKey(organizationId), logoKey(organizationId)];
    head.mockImplementationOnce(async () => {
      await expect(logoUrlOf(await confirm(second))).resolves.toBe(publicImageUrl(second));
      return STORED_PNG;
    });

    await expect(logoUrlOf(await confirm(third))).resolves.toBe(publicImageUrl(third));

    await expect(storedLogo()).resolves.toBe(third);
    expect(remove.mock.calls).toEqual([[first], [second]]);
  });

  it("stores and deletes nothing once the organization is deleted, whose folder is deleted as a whole", async () => {
    await setLogo(organization);
    const folder = `logos/${organization.organizationId}`;
    head.mockImplementationOnce(async () => {
      await prisma.organization.update({
        where: { id: organization.organizationId },
        data: { deletedAt: new Date(), logoKey: folder },
      });
      return STORED_PNG;
    });

    await expectError(
      await confirm(logoKey(organization.organizationId)),
      httpStatus.NOT_FOUND,
      errors.NOT_FOUND,
    );

    await expect(storedLogo()).resolves.toBe(folder);
    expect(remove).not.toHaveBeenCalled();
  });

  it("fails and deletes nothing while the logo keeps changing", async () => {
    const current = await setLogo(organization);
    const replaceSpy = vi.spyOn(repositories.organization, "replaceLogo").mockResolvedValue(false);
    onTestFinished(() => replaceSpy.mockRestore());

    const res = await confirm(logoKey(organization.organizationId));

    expect(res.status).toBe(httpStatus.INTERNAL_SERVER_ERROR);
    await expect(storedLogo()).resolves.toBe(current);
    expect(remove).not.toHaveBeenCalled();
  });

  it("refuses the file of another organization, even to an admin of both", async () => {
    const current = await setLogo(organization);
    const { owner } = organization;
    await prisma.organizationMember.create({
      data: { organizationId: stranger.organizationId, userId: owner.id, role: "admin" },
    });
    const theirs = await setLogo(stranger);

    for (const key of [
      theirs,
      `logos/${organization.organizationId}/../${stranger.organizationId}/logo.png`,
    ]) {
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
    const current = await setLogo(organization);
    const uploaded = logoKey(organization.organizationId);
    head.mockResolvedValue(stored);

    await expectError(await confirm(uploaded), httpStatus.BAD_REQUEST, errors.INVALID_DATA);

    expect(remove.mock.calls).toEqual(isDeleted ? [[uploaded]] : []);
    await expect(storedLogo()).resolves.toBe(current);
  });
});

describe("removing a logo (integration)", () => {
  async function removeLogo(user: SessionTestUser = organization.owner): Promise<Response> {
    return web(user, "DELETE", `/organizations/${organization.organizationId}/logo`);
  }

  it("clears the logo before it deletes the file", async () => {
    const key = await setLogo(organization);
    remove.mockImplementation(async () => {
      await expect(storedLogo()).resolves.toBeNull();
    });

    await expect(logoUrlOf(await removeLogo())).resolves.toBeNull();

    expect(remove.mock.calls).toEqual([[key]]);
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it("answers the same for an organization without a logo, and deletes nothing", async () => {
    await expect(logoUrlOf(await removeLogo())).resolves.toBeNull();

    expect(remove).not.toHaveBeenCalled();
  });

  it.each([
    { change: "a second logo", act: async () => confirm(logoKey(organization.organizationId)) },
    { change: "a removal", act: async () => removeLogo() },
  ])(
    "still succeeds and reports it when the storage refuses the delete of $change",
    async ({ act }) => {
      const key = await setLogo(organization);
      const refusal = new Error("storage is down");
      remove.mockRejectedValue(refusal);

      expect((await act()).status).toBe(httpStatus.OK);

      await expect(storedLogo()).resolves.not.toBe(key);
      expect(mockReportError.mock.calls).toEqual([
        [
          refusal,
          {
            extra: {
              stage: "logo-delete-object",
              organizationId: organization.organizationId,
              key,
            },
          },
        ],
      ]);
    },
  );
});

describe("the logo on organization answers (integration)", () => {
  it("is in every answer that returns the organization, and null for an organization without one", async () => {
    const logoUrl = publicImageUrl(await setLogo(organization));
    const answers = async (user: SessionTestUser) => {
      const rename: UpdateOrganizationBody = { name: "Renamed" };
      const listed = OrganizationListResponseSchema.parse(
        await (await web(user, "GET", "/organizations")).json(),
      );
      const last = LastOrganizationResponseSchema.parse(
        await (await web(user, "GET", "/organizations/last")).json(),
      );
      const [ensured, updated] = [
        await web(user, "POST", "/organizations/ensure"),
        await web(user, "PATCH", `/organizations/${listed.data[0]?.id ?? ""}`, rename),
      ];

      return [
        ...listed.data,
        last.data.organization,
        OrganizationResponseSchema.parse(await ensured.json()).data,
        OrganizationResponseSchema.parse(await updated.json()).data,
      ].map((answered) => answered?.logoUrl);
    };

    await expect(answers(organization.owner)).resolves.toEqual([
      logoUrl,
      logoUrl,
      logoUrl,
      logoUrl,
    ]);
    await expect(answers(stranger.owner)).resolves.toEqual([null, null, null, null]);
  });
});

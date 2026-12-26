import { httpStatus } from "@huglead/shared/constants";
import type { AvatarMutationResponse } from "@huglead/shared/dtos";
import type { AvatarConfirmBody, AvatarPresignBody } from "@huglead/shared/validators";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetSession, mockSend, mockGetSignedUrl } = vi.hoisted(() => ({
  mockGetSession: vi.fn<() => Promise<unknown>>(),
  mockSend: vi.fn<(command: unknown) => Promise<unknown>>(),
  mockGetSignedUrl: vi.fn<() => Promise<string>>(),
}));

vi.mock("../../src/lib/auth.js", () => ({
  auth: {
    api: { getSession: async () => ({ headers: new Headers(), response: await mockGetSession() }) },
    handler: vi.fn(),
  },
}));

class NotFoundMock extends Error {
  public constructor() {
    super("not found");
    this.name = "NotFound";
  }
}

class S3ClientMock {
  public send = mockSend;
}

vi.mock("@aws-sdk/client-s3", () => ({
  S3Client: S3ClientMock,
  PutObjectCommand: class {
    public constructor(public readonly input: unknown) {}
  },
  GetObjectCommand: class {
    public constructor(public readonly input: unknown) {}
  },
  DeleteObjectCommand: class {
    public constructor(public readonly input: unknown) {}
  },
  HeadObjectCommand: class {
    public constructor(public readonly input: unknown) {}
  },
  NotFound: NotFoundMock,
}));

vi.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: mockGetSignedUrl,
}));

const { app } = await import("../../src/app.js");
const { prisma, repositories } = await import("@huglead/db");
const { env } = await import("../../src/env.js");
const { storageService } = await import("../../src/services/storage.service.js");

const cdnPrefix = `${env.CDN_URL.replace(/\/+$/, "")}/`;
const testEmail = `avatar-integration-${randomUUID()}@example.com`;
let userId: string;

function authedSession() {
  return {
    user: {
      id: userId,
      email: testEmail,
      name: "Avatar Integration",
      emailVerified: true,
      createdAt: new Date("2026-04-01T00:00:00.000Z"),
      updatedAt: new Date("2026-04-01T00:00:00.000Z"),
      image: null,
    },
    session: {
      id: "s_1",
      userId,
      expiresAt: new Date("2099-01-01T00:00:00.000Z"),
    },
  };
}

beforeAll(async () => {
  const user = await prisma.user.create({
    data: {
      id: randomUUID(),
      email: testEmail,
      name: "Avatar Integration",
      emailVerified: true,
    },
  });
  userId = user.id;
});

afterAll(async () => {
  await prisma.user.delete({ where: { id: userId } });
  await prisma.$disconnect();
});

beforeEach(async () => {
  mockGetSession.mockReset();
  mockSend.mockReset();
  mockGetSignedUrl.mockReset();
  mockGetSignedUrl.mockResolvedValue("https://r2.example/signed-url");
  await prisma.user.update({ where: { id: userId }, data: { image: null } });
});

const validBody: AvatarPresignBody = {
  filename: "me.png",
  mediaType: "image/png",
  sizeBytes: 1024,
};

describe("POST /api/users/avatar/presign (integration)", () => {
  it("returns 400 for a disallowed media type", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession());

    const res = await app.request("/api/users/avatar/presign", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...validBody, mediaType: "image/gif" }),
    });

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
  });

  it("returns 400 when sizeBytes exceeds the cap", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession());

    const res = await app.request("/api/users/avatar/presign", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...validBody, sizeBytes: 5 * 1024 * 1024 + 1 }),
    });

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
  });
});

describe("POST /api/users/avatar (integration)", () => {
  it("returns 400 when the public url is not owned by the caller", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession());

    const body: AvatarConfirmBody = { publicUrl: `${cdnPrefix}avatars/someone-else/x.png` };
    const res = await app.request("/api/users/avatar", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
    const row = await prisma.user.findUnique({ where: { id: userId } });
    expect(row?.image).toBeNull();
  });

  it("returns 400 when the uploaded object does not exist in storage", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession());
    const headSpy = vi.spyOn(storageService, "publicObjectHead").mockResolvedValueOnce(null);

    try {
      const body: AvatarConfirmBody = { publicUrl: `${cdnPrefix}avatars/${userId}/uuid.png` };
      const res = await app.request("/api/users/avatar", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });

      expect(res.status).toBe(httpStatus.BAD_REQUEST);
      const row = await prisma.user.findUnique({ where: { id: userId } });
      expect(row?.image).toBeNull();
    } finally {
      headSpy.mockRestore();
    }
  });

  it("returns 400 and deletes the object when the uploaded object exceeds the size cap", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession());
    const headSpy = vi
      .spyOn(storageService, "publicObjectHead")
      .mockResolvedValueOnce({ contentLength: 5 * 1024 * 1024 + 1, contentType: "image/png" });
    const deleteSpy = vi
      .spyOn(storageService, "deletePublicObject")
      .mockResolvedValueOnce(undefined);

    try {
      const body: AvatarConfirmBody = { publicUrl: `${cdnPrefix}avatars/${userId}/huge.png` };
      const res = await app.request("/api/users/avatar", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });

      expect(res.status).toBe(httpStatus.BAD_REQUEST);
      expect(deleteSpy).toHaveBeenCalledWith(`avatars/${userId}/huge.png`);
      const row = await prisma.user.findUnique({ where: { id: userId } });
      expect(row?.image).toBeNull();
    } finally {
      deleteSpy.mockRestore();
      headSpy.mockRestore();
    }
  });

  it("returns 400 and deletes the object when it was stored as text/html under an image key", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession());
    const headSpy = vi
      .spyOn(storageService, "publicObjectHead")
      .mockResolvedValueOnce({ contentLength: 1024, contentType: "text/html" });
    const deleteSpy = vi
      .spyOn(storageService, "deletePublicObject")
      .mockResolvedValueOnce(undefined);

    try {
      const body: AvatarConfirmBody = { publicUrl: `${cdnPrefix}avatars/${userId}/xss.png` };
      const res = await app.request("/api/users/avatar", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });

      expect(res.status).toBe(httpStatus.BAD_REQUEST);
      expect(deleteSpy).toHaveBeenCalledWith(`avatars/${userId}/xss.png`);
      const row = await prisma.user.findUnique({ where: { id: userId } });
      expect(row?.image).toBeNull();
    } finally {
      deleteSpy.mockRestore();
      headSpy.mockRestore();
    }
  });

  it("sets user.image under E2E storage, which answers the head itself without reaching R2", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession());

    const publicUrl = `${cdnPrefix}avatars/${userId}/uuid.png`;
    const res = await app.request("/api/users/avatar", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ publicUrl } satisfies AvatarConfirmBody),
    });

    expect(res.status).toBe(httpStatus.OK);
    expect(((await res.json()) as AvatarMutationResponse).data.image).toBe(publicUrl);
    expect(mockSend).not.toHaveBeenCalled();

    const row = await prisma.user.findUnique({ where: { id: userId } });
    expect(row?.image).toBe(publicUrl);
  });

  it("deletes the file of an avatar that another confirm stored meanwhile", async () => {
    mockGetSession.mockResolvedValueOnce(authedSession());
    const [first, second, third] = ["first", "second", "third"].map(
      (name) => `avatars/${userId}/${name}.png`,
    );
    const headSpy = vi
      .spyOn(storageService, "publicObjectHead")
      .mockResolvedValueOnce({ contentLength: 1024, contentType: "image/png" });
    const findById = repositories.user.findById.bind(repositories.user);
    const findSpy = vi.spyOn(repositories.user, "findById").mockImplementationOnce(async (id) => {
      const read = await findById(id);
      await prisma.user.update({
        where: { id },
        data: { image: `${cdnPrefix}${String(second)}` },
      });
      return read;
    });
    const deleteSpy = vi.spyOn(storageService, "deletePublicObject").mockResolvedValue(undefined);
    await prisma.user.update({
      where: { id: userId },
      data: { image: `${cdnPrefix}${String(first)}` },
    });

    try {
      const res = await app.request("/api/users/avatar", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          publicUrl: `${cdnPrefix}${String(third)}`,
        } satisfies AvatarConfirmBody),
      });

      expect(res.status).toBe(httpStatus.OK);
      const row = await prisma.user.findUnique({ where: { id: userId } });
      expect(row?.image).toBe(`${cdnPrefix}${String(third)}`);
      expect(deleteSpy.mock.calls).toEqual([[second]]);
    } finally {
      deleteSpy.mockRestore();
      findSpy.mockRestore();
      headSpy.mockRestore();
    }
  });
});

import { avatarLimits, httpStatus, time } from "@huglead/shared/constants";
import {
  OrganizationLogoResponseSchema,
  type AvatarMutationResponse,
  type AvatarPresignResponse,
} from "@huglead/shared/dtos";
import type { AvatarConfirmBody, AvatarPresignBody } from "@huglead/shared/validators";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { emulators } from "../../helpers/emulators/context.js";

const { mockGetSession } = vi.hoisted(() => ({
  mockGetSession: vi.fn<() => Promise<unknown>>(),
}));

vi.mock("../../../src/lib/auth.js", () => ({
  auth: {
    api: { getSession: async () => ({ headers: new Headers(), response: await mockGetSession() }) },
    handler: vi.fn(),
  },
}));

const { app } = await import("../../../src/app.js");
const { prisma } = await import("@huglead/db");
const { env } = await import("../../../src/env.js");
const { deletedOrganizationService } = await import("../../../src/services/index.js");
const { storageService } = await import("../../../src/services/storage.service.js");

const { aws } = emulators();

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_TYPE = "image/png";

const testEmail = `r2-emulator-${randomUUID()}@example.com`;
const userId = randomUUID();

function authedSession() {
  return {
    user: {
      id: userId,
      email: testEmail,
      name: "R2 Emulator",
      emailVerified: true,
      createdAt: new Date("2026-04-01T00:00:00.000Z"),
      updatedAt: new Date("2026-04-01T00:00:00.000Z"),
      image: null,
    },
    session: { id: "s_1", userId, expiresAt: new Date("2099-01-01T00:00:00.000Z") },
  };
}

async function postJson(path: string, body: unknown): Promise<Response> {
  return app.request(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function presignedKey(url: string, bucket: string): string {
  const parsed = new URL(url);
  const prefix = `/${bucket}/`;

  expect(parsed.origin).toBe(aws.url);
  expect(parsed.pathname.startsWith(prefix)).toBe(true);
  expect(parsed.searchParams.get("X-Amz-Signature")).toMatch(/^[0-9a-f]{64}$/);

  return decodeURIComponent(parsed.pathname.slice(prefix.length));
}

function putBytes(url: string, contentType: string, bytes: Uint8Array): Promise<Response> {
  return fetch(url, { method: "PUT", headers: { "Content-Type": contentType }, body: bytes });
}

beforeAll(async () => {
  await prisma.user.create({
    data: { id: userId, email: testEmail, name: "R2 Emulator", emailVerified: true },
  });
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: userId } });
  await prisma.$disconnect();
});

beforeEach(() => {
  mockGetSession.mockReset();
  mockGetSession.mockResolvedValue(authedSession());
});

describe("Avatar storage against the aws emulator (integration, emulators)", () => {
  it("presigns, uploads, confirms and removes the avatar in the public bucket", async () => {
    const request: AvatarPresignBody = {
      filename: "avatar.png",
      mediaType: PNG_TYPE,
      sizeBytes: PNG_BYTES.byteLength,
    };
    const presignRes = await postJson("/api/users/avatar/presign", request);
    expect(presignRes.status).toBe(httpStatus.CREATED);
    const { uploadUrl, publicUrl } = ((await presignRes.json()) as AvatarPresignResponse).data;
    const key = presignedKey(uploadUrl, aws.publicBucket);
    expect(publicUrl).toBe(`${env.CDN_URL.replace(/\/+$/, "")}/${key}`);

    expect((await putBytes(uploadUrl, PNG_TYPE, PNG_BYTES)).status).toBe(httpStatus.OK);

    const confirm: AvatarConfirmBody = { publicUrl };
    const confirmRes = await postJson("/api/users/avatar", confirm);
    expect(confirmRes.status).toBe(httpStatus.OK);
    expect(((await confirmRes.json()) as AvatarMutationResponse).data.image).toBe(publicUrl);
    await expect(storageService.publicObjectHead(key)).resolves.not.toBeNull();

    const deleteRes = await app.request("/api/users/avatar", { method: "DELETE" });

    expect(deleteRes.status).toBe(httpStatus.OK);
    await expect(storageService.publicObjectHead(key)).resolves.toBeNull();
    await expect(prisma.user.findUnique({ where: { id: userId } })).resolves.toMatchObject({
      image: null,
    });
  });

  it("refuses to confirm an avatar that was presigned but never uploaded", async () => {
    const request: AvatarPresignBody = {
      filename: "avatar.png",
      mediaType: PNG_TYPE,
      sizeBytes: PNG_BYTES.byteLength,
    };
    const presignRes = await postJson("/api/users/avatar/presign", request);
    const { publicUrl } = ((await presignRes.json()) as AvatarPresignResponse).data;
    const confirm: AvatarConfirmBody = { publicUrl };

    const confirmRes = await postJson("/api/users/avatar", confirm);

    expect(confirmRes.status).toBe(httpStatus.BAD_REQUEST);
  });
});

describe("Logo storage against the aws emulator (integration, emulators)", () => {
  it("presigns, uploads, confirms and removes the logo in the public bucket", async () => {
    const organizationId = randomUUID();
    await prisma.organization.create({
      data: {
        id: organizationId,
        name: "R2 Emulator",
        slug: `r2-emulator-${organizationId}`,
        members: { create: { userId, role: "owner" } },
      },
    });
    onTestFinished(async () => {
      await prisma.organization.delete({ where: { id: organizationId } });
    });
    const path = `/api/organizations/${organizationId}/logo`;
    const request: AvatarPresignBody = {
      filename: "logo.png",
      mediaType: PNG_TYPE,
      sizeBytes: PNG_BYTES.byteLength,
    };

    const presignRes = await postJson(`${path}/presign`, request);
    expect(presignRes.status).toBe(httpStatus.CREATED);
    const { uploadUrl, publicUrl } = ((await presignRes.json()) as AvatarPresignResponse).data;
    const key = presignedKey(uploadUrl, aws.publicBucket);
    expect(key.startsWith(`logos/${organizationId}/`)).toBe(true);
    expect((await putBytes(uploadUrl, PNG_TYPE, PNG_BYTES)).status).toBe(httpStatus.OK);

    const confirmRes = await postJson(path, { publicUrl } satisfies AvatarConfirmBody);
    expect(confirmRes.status).toBe(httpStatus.OK);
    expect(OrganizationLogoResponseSchema.parse(await confirmRes.json()).data.logoUrl).toBe(
      publicUrl,
    );
    await expect(storageService.publicObjectHead(key)).resolves.not.toBeNull();

    const deleteRes = await app.request(path, { method: "DELETE" });

    expect(deleteRes.status).toBe(httpStatus.OK);
    await expect(storageService.publicObjectHead(key)).resolves.toBeNull();
  });
});

describe("Deleting an organization's logo files against the aws emulator (integration, emulators)", () => {
  function logoKeys(organizationId: string, count: number): string[] {
    return Array.from({ length: count }, () => `logos/${organizationId}/${randomUUID()}.png`);
  }

  async function storedOf(keys: readonly string[]): Promise<string[]> {
    const heads = await Promise.all(keys.map((key) => storageService.publicObjectHead(key)));
    return keys.filter((_, index) => heads[index] !== null);
  }

  async function deleteOrganizationWith(files: number) {
    const [organizationId, otherId] = [randomUUID(), randomUUID()];
    const unconfirmed = logoKeys(organizationId, files);
    const others = [...logoKeys(otherId, 1), ...logoKeys(`${organizationId}0`, 1)];

    for (const id of [organizationId, otherId]) {
      await prisma.organization.create({
        data: {
          id,
          name: "R2 Emulator",
          slug: `r2-emulator-${id}`,
          members: { create: { userId, role: "owner" } },
        },
      });
    }

    onTestFinished(async () => {
      await prisma.organization.deleteMany({ where: { id: { in: [organizationId, otherId] } } });
      await Promise.all(others.map((key) => storageService.deletePublicObject(key)));
    });
    await Promise.all(
      [...unconfirmed, ...others].map((key) =>
        storageService.putPublicObject(key, PNG_BYTES, PNG_TYPE),
      ),
    );

    const res = await app.request(`/api/organizations/${organizationId}`, { method: "DELETE" });

    expect(res.status).toBe(httpStatus.OK);
    return { organizationId, others, unconfirmed };
  }

  async function storedOrganization(id: string) {
    return prisma.organization.findUniqueOrThrow({ where: { id } });
  }

  it("deletes every file of the folder, up to two full pages, none of another organization, and keeps the folder marked while upload links work", async () => {
    const { organizationId, others, unconfirmed } = await deleteOrganizationWith(200);

    await expect(storedOf(unconfirmed)).resolves.toEqual([]);
    await expect(storedOf(others)).resolves.toEqual(others);
    await expect(storedOrganization(organizationId)).resolves.toMatchObject({
      deletedAt: expect.any(Date),
      logoKey: `logos/${organizationId}`,
    });
  });

  it("stops after 200 files, keeps the folder marked, and deletes the rest at the next try", async () => {
    const { organizationId, others, unconfirmed } = await deleteOrganizationWith(230);

    await expect(storedOf(unconfirmed)).resolves.toHaveLength(30);
    await expect(storedOrganization(organizationId)).resolves.toMatchObject({
      deletedAt: expect.any(Date),
      logoKey: `logos/${organizationId}`,
    });

    await prisma.organization.update({
      where: { id: organizationId },
      data: {
        deletedAt: new Date(Date.now() - avatarLimits.SIGNED_PUT_TTL_SECONDS * time.ONE_SECOND),
      },
    });
    await deletedOrganizationService.finish(organizationId);

    await expect(storedOf(unconfirmed)).resolves.toEqual([]);
    await expect(storedOf(others)).resolves.toEqual(others);
    await expect(storedOrganization(organizationId)).resolves.toMatchObject({ logoKey: null });
  });
});

describe("Public object writes against the aws emulator (integration, emulators)", () => {
  it("putPublicObject stores bytes that publicObjectHead reports by length and type", async () => {
    const key = `avatars/${userId}/${randomUUID()}.png`;
    onTestFinished(() => storageService.deletePublicObject(key));

    await storageService.putPublicObject(key, PNG_BYTES, PNG_TYPE);

    await expect(storageService.publicObjectHead(key)).resolves.toEqual({
      contentLength: PNG_BYTES.byteLength,
      contentType: PNG_TYPE,
    });
  });
});

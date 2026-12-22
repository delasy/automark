import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockEnv } = vi.hoisted(() => ({
  mockEnv: {
    E2E: false,
    R2_ACCOUNT_ID: "acct123",
    R2_PUBLIC_ACCESS_KEY_ID: "public-access-key",
    R2_PUBLIC_SECRET_ACCESS_KEY: "public-secret-key",
    R2_PUBLIC_BUCKET: "automark-static",
    R2_ENDPOINT: undefined as string | undefined,
    R2_FORCE_PATH_STYLE: false,
  },
}));

vi.mock("../../../src/env.js", () => ({ env: mockEnv }));

const { StorageService } = await import("../../../src/services/storage.service.js");

const AVATAR_KEY = "avatars/u_1/abc.png";

function originAndPath(url: string): string {
  const parsed = new URL(url);
  return `${parsed.origin}${parsed.pathname}`;
}

beforeEach(() => {
  mockEnv.R2_ENDPOINT = undefined;
  mockEnv.R2_FORCE_PATH_STYLE = false;
});

describe("presigned URLs", () => {
  it("presigns an upload virtual-hosted on the account's R2 host with the endpoint unset", async () => {
    const url = await new StorageService().presignPublicPut({
      key: AVATAR_KEY,
      contentType: "image/png",
      ttlSeconds: 600,
    });

    expect(originAndPath(url)).toBe(
      `https://automark-static.acct123.r2.cloudflarestorage.com/${AVATAR_KEY}`,
    );
  });

  it("presigns virtual-hosted on R2_ENDPOINT's host with path style off", async () => {
    mockEnv.R2_ENDPOINT = "https://s3.example.test";

    const url = await new StorageService().presignPublicPut({
      key: AVATAR_KEY,
      contentType: "image/png",
      ttlSeconds: 600,
    });

    expect(originAndPath(url)).toBe(`https://automark-static.s3.example.test/${AVATAR_KEY}`);
  });
});

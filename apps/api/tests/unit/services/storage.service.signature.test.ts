import { describe, expect, it, vi } from "vitest";

const { mockEnv } = vi.hoisted(() => ({
  mockEnv: {
    E2E: false,
    R2_ACCOUNT_ID: "acct123",
    R2_PUBLIC_ACCESS_KEY_ID: "public-access-key",
    R2_PUBLIC_SECRET_ACCESS_KEY: "public-secret-key",
    R2_PUBLIC_BUCKET: "automark-static",
  },
}));

vi.mock("../../../src/env.js", () => ({ env: mockEnv }));

const { StorageService } = await import("../../../src/services/storage.service.js");

function signedHeaders(url: string): string[] {
  const raw = new URL(url).searchParams.get("X-Amz-SignedHeaders") ?? "";
  return raw.split(";").filter((it) => it.length > 0);
}

describe("presigned PUT signatures", () => {
  it("cover the content type", async () => {
    const url = await new StorageService().presignPublicPut({
      key: "avatars/u_1/abc.png",
      contentType: "image/png",
      ttlSeconds: 600,
    });

    expect(signedHeaders(url)).toContain("content-type");
  });

  it("cover the content length when it is given", async () => {
    const url = await new StorageService().presignPublicPut({
      key: "avatars/u_1/abc.png",
      contentType: "image/png",
      contentLength: 1024,
      ttlSeconds: 600,
    });

    expect(signedHeaders(url)).toContain("content-length");
  });
});

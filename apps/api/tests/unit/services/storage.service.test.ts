import { beforeEach, describe, expect, it, vi } from "vitest";

interface CommandInput {
  Bucket: string;
  Key: string;
  ContentType?: string;
  CacheControl?: string;
  Body?: Buffer | Uint8Array;
}

class NotFoundMock extends Error {
  public constructor() {
    super("not found");
    this.name = "NotFound";
  }
}

const { mockSend, mockEnv } = vi.hoisted(() => ({
  mockSend: vi.fn<(command: unknown) => Promise<unknown>>(),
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

class S3ClientMock {
  public send = mockSend;
}

class PutObjectCommandMock {
  public constructor(public readonly input: CommandInput) {}
}

class DeleteObjectCommandMock {
  public constructor(public readonly input: CommandInput) {}
}

class HeadObjectCommandMock {
  public constructor(public readonly input: CommandInput) {}
}

vi.mock("@aws-sdk/client-s3", () => ({
  S3Client: S3ClientMock,
  PutObjectCommand: PutObjectCommandMock,
  DeleteObjectCommand: DeleteObjectCommandMock,
  HeadObjectCommand: HeadObjectCommandMock,
  NotFound: NotFoundMock,
}));

vi.mock("../../../src/env.js", () => ({ env: mockEnv }));

const { StorageService } = await import("../../../src/services/storage.service.js");

beforeEach(() => {
  vi.clearAllMocks();
  mockEnv.E2E = false;
  mockEnv.R2_ENDPOINT = undefined;
  mockEnv.R2_FORCE_PATH_STYLE = false;
});

type Storage = InstanceType<typeof StorageService>;

describe("StorageService under E2E", () => {
  it.each([
    [
      "putPublicObject",
      (storage: Storage) => storage.putPublicObject("k", Buffer.from([1]), "image/png"),
      undefined,
    ],
    ["deletePublicObject", (storage: Storage) => storage.deletePublicObject("k"), undefined],
  ])("%s answers without touching R2", async (_method, call, expected) => {
    mockEnv.E2E = true;

    expect(await call(new StorageService())).toBe(expected);
    expect(mockSend).not.toHaveBeenCalled();
  });
});

describe("StorageService.putPublicObject", () => {
  it("stores a public object with the cache policy it is given", async () => {
    mockSend.mockResolvedValueOnce({});
    const body = Buffer.from([1]);

    await new StorageService().putPublicObject(
      "avatars/u_1/abc.png",
      body,
      "image/png",
      "public, max-age=31536000, immutable",
    );

    expect(mockSend).toHaveBeenCalledWith(
      new PutObjectCommandMock({
        Bucket: "automark-static",
        Key: "avatars/u_1/abc.png",
        Body: body,
        ContentType: "image/png",
        CacheControl: "public, max-age=31536000, immutable",
      }),
    );
  });
});

describe("StorageService.publicObjectHead", () => {
  it("returns a null content length when the head response omits it", async () => {
    mockSend.mockResolvedValueOnce({});

    const result = await new StorageService().publicObjectHead("avatars/u_1/abc.png");

    expect(result).toEqual({ contentLength: null, contentType: null });
  });

  it("rethrows non-NotFound errors", async () => {
    const err = new Error("access denied");
    mockSend.mockRejectedValueOnce(err);

    await expect(new StorageService().publicObjectHead("avatars/u_1/abc.png")).rejects.toBe(err);
  });
});

describe("object head normalization", () => {
  it("preserves present zero and empty metadata", async () => {
    mockSend.mockResolvedValueOnce({ ContentLength: 0, ContentType: "" });

    await expect(new StorageService().publicObjectHead("avatars/empty")).resolves.toEqual({
      contentLength: 0,
      contentType: "",
    });
  });
});

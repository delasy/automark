import { avatarLimits, httpStatus } from "@huglead/shared/constants";
import type { AvatarPresignBody } from "@huglead/shared/validators";
import type { LookupAddress } from "node:dns";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockDeep, type DeepMockProxy } from "vitest-mock-extended";
import type { PinnedAgent, PinnedResponse } from "../../../src/lib/web/pinned-agent.js";
import type { StorageService } from "../../../src/services/storage.service.js";

type MockLookup = (hostname: string, options: { all: true }) => Promise<LookupAddress[]>;

const PUBLIC_ADDRESS: LookupAddress = { address: "93.184.216.34", family: 4 };

const { mockRepositories, mockReportError, mockRandomUUID, mockEnv, mockAgent, mockLookup } =
  vi.hoisted(() => ({
    mockRepositories: {
      user: {
        findById: vi.fn(),
        replaceImage: vi.fn(),
        updateImage: vi.fn(),
      },
    },
    mockReportError: vi.fn(),
    mockRandomUUID: vi.fn<() => string>(),
    mockEnv: { CDN_URL: "https://cdn.test" },
    mockAgent: {
      fetch: vi.fn<PinnedAgent["fetch"]>(),
      pin: vi.fn<PinnedAgent["pin"]>(),
      release: vi.fn<PinnedAgent["release"]>(),
    },
    mockLookup: vi.fn<MockLookup>(),
  }));

const mockFetch = mockAgent.fetch;

vi.mock("node:dns/promises", () => ({ lookup: mockLookup }));

vi.mock("@huglead/db", () => ({ repositories: mockRepositories }));

vi.mock("../../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../src/lib/error-reporting.js")>()),
  reportError: mockReportError,
}));

vi.mock("../../../src/lib/web/pinned-agent.js", async (importActual) => ({
  ...(await importActual<typeof import("../../../src/lib/web/pinned-agent.js")>()),
  createPinnedAgent: () => mockAgent,
}));

vi.mock("node:crypto", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:crypto")>();
  return { ...actual, randomUUID: mockRandomUUID };
});

vi.mock("../../../src/env.js", () => ({ env: mockEnv }));

const { AvatarService } = await import("../../../src/services/avatar.service.js");
const {
  ImageMediaTypeError: AvatarObjectMediaTypeError,
  ImageMissingError: AvatarObjectMissingError,
  ImageTooLargeError: AvatarObjectTooLargeError,
  ImageUrlNotOwnedError: AvatarUrlNotOwnedError,
} = await import("../../../src/services/public-images.service.js");

function makeStorage(): DeepMockProxy<StorageService> {
  return mockDeep<StorageService>();
}

const presignRequest: AvatarPresignBody = {
  filename: "me.png",
  mediaType: "image/png",
  sizeBytes: 1024,
};

beforeEach(() => {
  vi.clearAllMocks();
  mockRandomUUID.mockReturnValue("uuid-1");
  mockLookup.mockResolvedValue([PUBLIC_ADDRESS]);
  mockAgent.release.mockResolvedValue(undefined);
  mockRepositories.user.replaceImage.mockResolvedValue(true);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("AvatarService.presign", () => {
  it("signs a public PUT for a key under the user's avatar prefix and returns the CDN public url", async () => {
    const storage = makeStorage();
    storage.presignPublicPut.mockResolvedValueOnce("https://r2/public-put");

    const result = await new AvatarService(storage).presign({
      userId: "u_1",
      request: presignRequest,
    });

    expect(result).toEqual({
      uploadUrl: "https://r2/public-put",
      publicUrl: "https://cdn.test/avatars/u_1/uuid-1.png",
    });
    expect(storage.presignPublicPut).toHaveBeenCalledWith({
      key: "avatars/u_1/uuid-1.png",
      contentType: "image/png",
      contentLength: 1024,
      ttlSeconds: avatarLimits.SIGNED_PUT_TTL_SECONDS,
    });
  });

  it("maps the media type to its file extension in the object key", async () => {
    const storage = makeStorage();
    storage.presignPublicPut.mockResolvedValue("https://r2/public-put");

    const result = await new AvatarService(storage).presign({
      userId: "u_1",
      request: { ...presignRequest, mediaType: "image/jpeg" },
    });

    expect(result.publicUrl).toBe("https://cdn.test/avatars/u_1/uuid-1.jpg");
    expect(storage.presignPublicPut).toHaveBeenCalledWith(
      expect.objectContaining({ key: "avatars/u_1/uuid-1.jpg", contentType: "image/jpeg" }),
    );
  });
});

describe("AvatarService.confirm", () => {
  it("rejects with AvatarUrlNotOwnedError when the url is not under the CDN prefix", async () => {
    const storage = makeStorage();

    await expect(
      new AvatarService(storage).confirm("u_1", "https://evil.test/avatars/u_1/uuid-1.png"),
    ).rejects.toBeInstanceOf(AvatarUrlNotOwnedError);

    expect(storage.publicObjectHead).not.toHaveBeenCalled();
    expect(mockRepositories.user.replaceImage).not.toHaveBeenCalled();
  });

  it("rejects with AvatarUrlNotOwnedError when the key belongs to a different user", async () => {
    const storage = makeStorage();

    await expect(
      new AvatarService(storage).confirm("u_1", "https://cdn.test/avatars/u_2/uuid-1.png"),
    ).rejects.toBeInstanceOf(AvatarUrlNotOwnedError);

    expect(mockRepositories.user.replaceImage).not.toHaveBeenCalled();
  });

  it("rejects with AvatarObjectMissingError when the object does not exist in storage", async () => {
    const storage = makeStorage();
    storage.publicObjectHead.mockResolvedValueOnce(null);

    await expect(
      new AvatarService(storage).confirm("u_1", "https://cdn.test/avatars/u_1/uuid-1.png"),
    ).rejects.toBeInstanceOf(AvatarObjectMissingError);

    expect(storage.publicObjectHead).toHaveBeenCalledWith("avatars/u_1/uuid-1.png");
    expect(mockRepositories.user.replaceImage).not.toHaveBeenCalled();
  });

  it("rejects with AvatarObjectTooLargeError and deletes the object when it exceeds the size cap", async () => {
    const storage = makeStorage();
    storage.publicObjectHead.mockResolvedValueOnce({
      contentLength: avatarLimits.MAX_BYTES + 1,
      contentType: "image/png",
    });
    mockRepositories.user.findById.mockResolvedValueOnce({ id: "u_1", image: null });
    storage.deletePublicObject.mockResolvedValueOnce(undefined);

    await expect(
      new AvatarService(storage).confirm("u_1", "https://cdn.test/avatars/u_1/uuid-1.png"),
    ).rejects.toBeInstanceOf(AvatarObjectTooLargeError);

    expect(storage.deletePublicObject).toHaveBeenCalledWith("avatars/u_1/uuid-1.png");
    expect(mockRepositories.user.replaceImage).not.toHaveBeenCalled();
  });

  it.each(["text/html", "image/svg+xml", "application/octet-stream"])(
    "rejects with AvatarObjectMediaTypeError and deletes the object when it is stored as %s",
    async (contentType) => {
      const storage = makeStorage();
      storage.publicObjectHead.mockResolvedValueOnce({ contentLength: 1024, contentType });
      mockRepositories.user.findById.mockResolvedValueOnce({ id: "u_1", image: null });
      storage.deletePublicObject.mockResolvedValueOnce(undefined);

      await expect(
        new AvatarService(storage).confirm("u_1", "https://cdn.test/avatars/u_1/uuid-1.png"),
      ).rejects.toBeInstanceOf(AvatarObjectMediaTypeError);

      expect(storage.deletePublicObject).toHaveBeenCalledWith("avatars/u_1/uuid-1.png");
      expect(mockRepositories.user.replaceImage).not.toHaveBeenCalled();
    },
  );

  it("rejects when the head response omits the content type entirely", async () => {
    const storage = makeStorage();
    storage.publicObjectHead.mockResolvedValueOnce({ contentLength: 1024, contentType: null });
    mockRepositories.user.findById.mockResolvedValueOnce({ id: "u_1", image: null });
    storage.deletePublicObject.mockResolvedValueOnce(undefined);

    await expect(
      new AvatarService(storage).confirm("u_1", "https://cdn.test/avatars/u_1/uuid-1.png"),
    ).rejects.toBeInstanceOf(AvatarObjectMediaTypeError);

    expect(mockRepositories.user.replaceImage).not.toHaveBeenCalled();
  });

  it("persists the image when the stored content type carries a charset parameter", async () => {
    const storage = makeStorage();
    storage.publicObjectHead.mockResolvedValueOnce({
      contentLength: 1024,
      contentType: "image/png; charset=binary",
    });
    mockRepositories.user.findById.mockResolvedValueOnce({ id: "u_1", image: null });

    const result = await new AvatarService(storage).confirm(
      "u_1",
      "https://cdn.test/avatars/u_1/uuid-1.png",
    );

    expect(result).toBe("https://cdn.test/avatars/u_1/uuid-1.png");
    expect(storage.deletePublicObject).not.toHaveBeenCalled();
  });

  it("persists the image when the object is exactly at the size cap", async () => {
    const storage = makeStorage();
    storage.publicObjectHead.mockResolvedValueOnce({
      contentLength: avatarLimits.MAX_BYTES,
      contentType: "image/png",
    });
    mockRepositories.user.findById.mockResolvedValueOnce({ id: "u_1", image: null });

    const result = await new AvatarService(storage).confirm(
      "u_1",
      "https://cdn.test/avatars/u_1/uuid-1.png",
    );

    expect(result).toBe("https://cdn.test/avatars/u_1/uuid-1.png");
    expect(mockRepositories.user.replaceImage).toHaveBeenCalledWith(
      "u_1",
      null,
      "https://cdn.test/avatars/u_1/uuid-1.png",
    );
    expect(storage.deletePublicObject).not.toHaveBeenCalled();
  });

  it("persists the image and returns the url when the object exists and the user had no prior avatar", async () => {
    const storage = makeStorage();
    storage.publicObjectHead.mockResolvedValueOnce({
      contentLength: 1024,
      contentType: "image/png",
    });
    mockRepositories.user.findById.mockResolvedValueOnce({ id: "u_1", image: null });

    const result = await new AvatarService(storage).confirm(
      "u_1",
      "https://cdn.test/avatars/u_1/uuid-1.png",
    );

    expect(result).toBe("https://cdn.test/avatars/u_1/uuid-1.png");
    expect(mockRepositories.user.replaceImage).toHaveBeenCalledWith(
      "u_1",
      null,
      "https://cdn.test/avatars/u_1/uuid-1.png",
    );
    expect(storage.deletePublicObject).not.toHaveBeenCalled();
  });

  it("persists the image when the head response omits ContentLength", async () => {
    const storage = makeStorage();
    storage.publicObjectHead.mockResolvedValueOnce({
      contentLength: null,
      contentType: "image/png",
    });
    mockRepositories.user.findById.mockResolvedValueOnce({ id: "u_1", image: null });

    const result = await new AvatarService(storage).confirm(
      "u_1",
      "https://cdn.test/avatars/u_1/uuid-1.png",
    );

    expect(result).toBe("https://cdn.test/avatars/u_1/uuid-1.png");
    expect(mockRepositories.user.replaceImage).toHaveBeenCalledWith(
      "u_1",
      null,
      "https://cdn.test/avatars/u_1/uuid-1.png",
    );
    expect(storage.deletePublicObject).not.toHaveBeenCalled();
  });

  it("deletes the previous owned avatar object after switching to the new one", async () => {
    const storage = makeStorage();
    storage.publicObjectHead.mockResolvedValueOnce({
      contentLength: 1024,
      contentType: "image/png",
    });
    mockRepositories.user.findById.mockResolvedValueOnce({
      id: "u_1",
      image: "https://cdn.test/avatars/u_1/old.png",
    });
    storage.deletePublicObject.mockResolvedValueOnce(undefined);

    await new AvatarService(storage).confirm("u_1", "https://cdn.test/avatars/u_1/uuid-1.png");

    expect(storage.deletePublicObject).toHaveBeenCalledWith("avatars/u_1/old.png");
  });

  it("does not delete when the previous avatar key equals the new key", async () => {
    const storage = makeStorage();
    storage.publicObjectHead.mockResolvedValueOnce({
      contentLength: 1024,
      contentType: "image/png",
    });
    mockRepositories.user.findById.mockResolvedValueOnce({
      id: "u_1",
      image: "https://cdn.test/avatars/u_1/uuid-1.png",
    });

    await new AvatarService(storage).confirm("u_1", "https://cdn.test/avatars/u_1/uuid-1.png");

    expect(storage.deletePublicObject).not.toHaveBeenCalled();
  });

  it("does not delete when the previous image url is not an owned avatar url", async () => {
    const storage = makeStorage();
    storage.publicObjectHead.mockResolvedValueOnce({
      contentLength: 1024,
      contentType: "image/png",
    });
    mockRepositories.user.findById.mockResolvedValueOnce({
      id: "u_1",
      image: "https://external.test/legacy.png",
    });

    await new AvatarService(storage).confirm("u_1", "https://cdn.test/avatars/u_1/uuid-1.png");

    expect(storage.deletePublicObject).not.toHaveBeenCalled();
  });

  it("stores nothing for a user who is gone", async () => {
    const storage = makeStorage();
    storage.publicObjectHead.mockResolvedValueOnce({
      contentLength: 1024,
      contentType: "image/png",
    });
    mockRepositories.user.findById.mockResolvedValueOnce(null);

    await expect(
      new AvatarService(storage).confirm("u_1", "https://cdn.test/avatars/u_1/uuid-1.png"),
    ).rejects.toMatchObject({ status: httpStatus.NOT_FOUND });

    expect(mockRepositories.user.replaceImage).not.toHaveBeenCalled();
  });

  it("fails, and deletes nothing, when the image keeps changing", async () => {
    const storage = makeStorage();
    storage.publicObjectHead.mockResolvedValueOnce({
      contentLength: 1024,
      contentType: "image/png",
    });
    mockRepositories.user.findById.mockResolvedValue({ id: "u_1", image: null });
    mockRepositories.user.replaceImage.mockResolvedValue(false);

    await expect(
      new AvatarService(storage).confirm("u_1", "https://cdn.test/avatars/u_1/uuid-1.png"),
    ).rejects.toThrow("kept changing");

    expect(storage.deletePublicObject).not.toHaveBeenCalled();
  });

  it("reports a failed previous-object delete to error tracking but still resolves", async () => {
    const storage = makeStorage();
    storage.publicObjectHead.mockResolvedValueOnce({
      contentLength: 1024,
      contentType: "image/png",
    });
    mockRepositories.user.findById.mockResolvedValueOnce({
      id: "u_1",
      image: "https://cdn.test/avatars/u_1/old.png",
    });
    storage.deletePublicObject.mockRejectedValueOnce(new Error("r2 down"));

    const result = await new AvatarService(storage).confirm(
      "u_1",
      "https://cdn.test/avatars/u_1/uuid-1.png",
    );

    expect(result).toBe("https://cdn.test/avatars/u_1/uuid-1.png");
    expect(mockReportError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({
        extra: expect.objectContaining({ stage: "avatar-delete-object", userId: "u_1" }),
      }),
    );
  });
});

function pinnedHeaders(headers: Record<string, string>): PinnedResponse["headers"] {
  return { get: (name) => headers[name.toLowerCase()] ?? null };
}

function streamingResponse(
  body: Uint8Array | null,
  headers: Record<string, string> = {},
  status = 200,
): PinnedResponse {
  const stream =
    body === null
      ? null
      : new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(body);
            controller.close();
          },
        });

  return {
    ok: status >= httpStatus.OK && status < httpStatus.MULTIPLE_CHOICES,
    status,
    headers: pinnedHeaders(headers),
    body: stream,
  };
}

function redirectResponse(location: string): PinnedResponse {
  return streamingResponse(null, { location }, 302);
}

const FETCH_INIT = { signal: expect.any(AbortSignal) as AbortSignal };

describe("AvatarService.storeFromExternalUrl", () => {
  it("skips re-hosting and returns null when the source url is already on our CDN origin", async () => {
    const storage = makeStorage();

    const result = await new AvatarService(storage).storeFromExternalUrl(
      "u_1",
      "https://cdn.test/avatars/u_1/existing.png",
    );

    expect(result).toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
    expect(storage.putPublicObject).not.toHaveBeenCalled();
  });

  it("downloads, re-uploads to the public bucket, persists the CDN url, and returns it", async () => {
    const storage = makeStorage();
    storage.putPublicObject.mockResolvedValueOnce(undefined);
    mockFetch.mockResolvedValueOnce(
      streamingResponse(new Uint8Array([1, 2, 3, 4]), {
        "content-type": "image/png; charset=utf-8",
      }),
    );

    const result = await new AvatarService(storage).storeFromExternalUrl(
      "u_1",
      "https://lh3.googleusercontent.com/a/abc",
    );

    expect(result).toBe("https://cdn.test/avatars/u_1/uuid-1.png");
    expect(mockFetch).toHaveBeenCalledWith("https://lh3.googleusercontent.com/a/abc", FETCH_INIT);
    expect(storage.putPublicObject).toHaveBeenCalledWith(
      "avatars/u_1/uuid-1.png",
      Buffer.from([1, 2, 3, 4]),
      "image/png",
    );
    expect(mockRepositories.user.updateImage).toHaveBeenCalledWith(
      "u_1",
      "https://cdn.test/avatars/u_1/uuid-1.png",
    );
  });

  it("pins the connection to the addresses the SSRF check already validated", async () => {
    const storage = makeStorage();
    storage.putPublicObject.mockResolvedValueOnce(undefined);
    mockFetch.mockResolvedValueOnce(
      streamingResponse(new Uint8Array([1]), { "content-type": "image/png" }),
    );

    await new AvatarService(storage).storeFromExternalUrl(
      "u_1",
      "https://lh3.googleusercontent.com/a/abc",
    );

    expect(mockAgent.pin).toHaveBeenCalledWith("lh3.googleusercontent.com", [PUBLIC_ADDRESS]);
    expect(mockAgent.release).toHaveBeenCalled();
  });

  it("releases the pinned agent even when the download throws", async () => {
    const storage = makeStorage();
    mockFetch.mockRejectedValueOnce(new Error("network down"));

    await new AvatarService(storage).storeFromExternalUrl(
      "u_1",
      "https://lh3.googleusercontent.com/a/boom",
    );

    expect(mockAgent.release).toHaveBeenCalled();
  });

  it("maps the media type to its extension in the stored key", async () => {
    const storage = makeStorage();
    storage.putPublicObject.mockResolvedValueOnce(undefined);
    mockFetch.mockResolvedValueOnce(
      streamingResponse(new Uint8Array([9]), {
        "content-type": "image/jpeg",
        "content-length": "not-a-number",
      }),
    );

    const result = await new AvatarService(storage).storeFromExternalUrl(
      "u_1",
      "https://lh3.googleusercontent.com/a/jpg",
    );

    expect(result).toBe("https://cdn.test/avatars/u_1/uuid-1.jpg");
    expect(storage.putPublicObject).toHaveBeenCalledWith(
      "avatars/u_1/uuid-1.jpg",
      Buffer.from([9]),
      "image/jpeg",
    );
  });

  it("returns null when the fetch response is not ok", async () => {
    const storage = makeStorage();
    mockFetch.mockResolvedValueOnce(streamingResponse(null, {}, 404));

    const result = await new AvatarService(storage).storeFromExternalUrl(
      "u_1",
      "https://lh3.googleusercontent.com/a/missing",
    );

    expect(result).toBeNull();
    expect(storage.putPublicObject).not.toHaveBeenCalled();
    expect(mockRepositories.user.updateImage).not.toHaveBeenCalled();
  });

  it("returns null when the response has no body", async () => {
    const storage = makeStorage();
    mockFetch.mockResolvedValueOnce(streamingResponse(null, {}, 200));

    const result = await new AvatarService(storage).storeFromExternalUrl(
      "u_1",
      "https://lh3.googleusercontent.com/a/empty",
    );

    expect(result).toBeNull();
    expect(storage.putPublicObject).not.toHaveBeenCalled();
  });

  it("returns null when the response has no content-type header", async () => {
    const storage = makeStorage();
    mockFetch.mockResolvedValueOnce(streamingResponse(new Uint8Array([1, 2, 3])));

    const result = await new AvatarService(storage).storeFromExternalUrl(
      "u_1",
      "https://lh3.googleusercontent.com/a/no-type",
    );

    expect(result).toBeNull();
    expect(storage.putPublicObject).not.toHaveBeenCalled();
  });

  it("returns null when the content-type has no media type before its parameters", async () => {
    const storage = makeStorage();
    mockFetch.mockResolvedValueOnce(
      streamingResponse(new Uint8Array([1]), { "content-type": ";charset=utf-8" }),
    );

    const result = await new AvatarService(storage).storeFromExternalUrl(
      "u_1",
      "https://lh3.googleusercontent.com/a/blank-type",
    );

    expect(result).toBeNull();
    expect(storage.putPublicObject).not.toHaveBeenCalled();
  });

  it("returns null for a disallowed media type", async () => {
    const storage = makeStorage();
    mockFetch.mockResolvedValueOnce(
      streamingResponse(new Uint8Array([1]), { "content-type": "image/gif" }),
    );

    const result = await new AvatarService(storage).storeFromExternalUrl(
      "u_1",
      "https://lh3.googleusercontent.com/a/gif",
    );

    expect(result).toBeNull();
    expect(storage.putPublicObject).not.toHaveBeenCalled();
  });

  it("returns null when the declared content-length exceeds the size cap", async () => {
    const storage = makeStorage();
    mockFetch.mockResolvedValueOnce(
      streamingResponse(new Uint8Array([1]), {
        "content-type": "image/png",
        "content-length": String(avatarLimits.MAX_BYTES + 1),
      }),
    );

    const result = await new AvatarService(storage).storeFromExternalUrl(
      "u_1",
      "https://lh3.googleusercontent.com/a/too-big",
    );

    expect(result).toBeNull();
    expect(storage.putPublicObject).not.toHaveBeenCalled();
  });

  it("returns null when the streamed body exceeds the size cap mid-download", async () => {
    const storage = makeStorage();
    mockFetch.mockResolvedValueOnce(
      streamingResponse(new Uint8Array(avatarLimits.MAX_BYTES + 1), {
        "content-type": "image/png",
      }),
    );

    const result = await new AvatarService(storage).storeFromExternalUrl(
      "u_1",
      "https://lh3.googleusercontent.com/a/streamed-too-big",
    );

    expect(result).toBeNull();
    expect(storage.putPublicObject).not.toHaveBeenCalled();
    expect(mockRepositories.user.updateImage).not.toHaveBeenCalled();
  });

  it("skips empty chunks while reading the body stream and stores the remaining bytes", async () => {
    const storage = makeStorage();
    storage.putPublicObject.mockResolvedValueOnce(undefined);

    const rawStream = new ReadableStream<Uint8Array | undefined>({
      start(controller) {
        controller.enqueue(undefined);
        controller.enqueue(new Uint8Array([7]));
        controller.close();
      },
    });
    const response = streamingResponse(new Uint8Array([7]), { "content-type": "image/png" });
    mockFetch.mockResolvedValueOnce({
      ...response,
      body: rawStream as ReadableStream<Uint8Array>,
    });

    const result = await new AvatarService(storage).storeFromExternalUrl(
      "u_1",
      "https://lh3.googleusercontent.com/a/chunked",
    );

    expect(result).toBe("https://cdn.test/avatars/u_1/uuid-1.png");
    expect(storage.putPublicObject).toHaveBeenCalledWith(
      "avatars/u_1/uuid-1.png",
      Buffer.from([7]),
      "image/png",
    );
  });

  it("reports a download failure to error tracking without the acting user's id and returns null", async () => {
    const storage = makeStorage();
    mockFetch.mockRejectedValueOnce(new Error("network down"));

    const result = await new AvatarService(storage).storeFromExternalUrl(
      "u_1",
      "https://lh3.googleusercontent.com/a/boom",
    );

    expect(result).toBeNull();
    expect(mockReportError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({
        extra: {
          stage: "avatar-store-external",
          sourceUrl: "https://lh3.googleusercontent.com/a/boom",
        },
      }),
    );
  });

  it("refuses to fetch a non-public source url and returns null", async () => {
    const storage = makeStorage();

    const result = await new AvatarService(storage).storeFromExternalUrl(
      "u_1",
      "http://169.254.169.254/latest/meta-data/",
    );

    expect(result).toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
    expect(storage.putPublicObject).not.toHaveBeenCalled();
    expect(mockRepositories.user.updateImage).not.toHaveBeenCalled();
  });

  it("refuses to fetch a source url whose hostname resolves to a private address", async () => {
    const storage = makeStorage();
    mockLookup.mockResolvedValueOnce([{ address: "169.254.169.254", family: 4 }]);

    const result = await new AvatarService(storage).storeFromExternalUrl(
      "u_1",
      "https://avatar.attacker.test/a.png",
    );

    expect(result).toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
    expect(storage.putPublicObject).not.toHaveBeenCalled();
    expect(mockRepositories.user.updateImage).not.toHaveBeenCalled();
  });

  it("never requests a redirect hop whose host resolves to a private address", async () => {
    const storage = makeStorage();
    mockFetch.mockResolvedValueOnce(redirectResponse("https://redirected.attacker.test/a.png"));
    mockLookup
      .mockResolvedValueOnce([PUBLIC_ADDRESS])
      .mockResolvedValueOnce([{ address: "10.0.0.7", family: 4 }]);

    const result = await new AvatarService(storage).storeFromExternalUrl(
      "u_1",
      "https://lh3.googleusercontent.com/a/redirect",
    );

    expect(result).toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledWith(
      "https://lh3.googleusercontent.com/a/redirect",
      FETCH_INIT,
    );
    expect(storage.putPublicObject).not.toHaveBeenCalled();
    expect(mockRepositories.user.updateImage).not.toHaveBeenCalled();
  });

  it("never requests a redirect hop that points at a private/blocked literal address", async () => {
    const storage = makeStorage();
    mockFetch.mockResolvedValueOnce(redirectResponse("http://169.254.169.254/latest/meta-data/"));

    const result = await new AvatarService(storage).storeFromExternalUrl(
      "u_1",
      "https://lh3.googleusercontent.com/a/redirect",
    );

    expect(result).toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(storage.putPublicObject).not.toHaveBeenCalled();
    expect(mockRepositories.user.updateImage).not.toHaveBeenCalled();
  });

  it("resolves a relative redirect against the hop it came from before revalidating it", async () => {
    const storage = makeStorage();
    mockFetch.mockResolvedValueOnce(redirectResponse("/latest/meta-data/"));
    mockLookup
      .mockResolvedValueOnce([PUBLIC_ADDRESS])
      .mockResolvedValueOnce([{ address: "169.254.169.254", family: 4 }]);

    const result = await new AvatarService(storage).storeFromExternalUrl(
      "u_1",
      "https://avatar.attacker.test/a.png",
    );

    expect(result).toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(storage.putPublicObject).not.toHaveBeenCalled();
  });

  it("re-hosts normally when a redirect still lands on a public host", async () => {
    const storage = makeStorage();
    storage.putPublicObject.mockResolvedValueOnce(undefined);
    mockFetch
      .mockResolvedValueOnce(redirectResponse("https://lh3.googleusercontent.com/a/final"))
      .mockResolvedValueOnce(
        streamingResponse(new Uint8Array([5, 6]), { "content-type": "image/png" }),
      );

    const result = await new AvatarService(storage).storeFromExternalUrl(
      "u_1",
      "https://lh3.googleusercontent.com/a/redirect",
    );

    expect(result).toBe("https://cdn.test/avatars/u_1/uuid-1.png");
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(mockFetch).toHaveBeenLastCalledWith(
      "https://lh3.googleusercontent.com/a/final",
      FETCH_INIT,
    );
    expect(storage.putPublicObject).toHaveBeenCalledWith(
      "avatars/u_1/uuid-1.png",
      Buffer.from([5, 6]),
      "image/png",
    );
  });

  it("gives up once the source url redirects more times than the hop cap allows", async () => {
    const storage = makeStorage();
    mockFetch.mockResolvedValue(redirectResponse("https://lh3.googleusercontent.com/a/loop"));

    const result = await new AvatarService(storage).storeFromExternalUrl(
      "u_1",
      "https://lh3.googleusercontent.com/a/redirect",
    );

    expect(result).toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(4);
    expect(storage.putPublicObject).not.toHaveBeenCalled();
  });

  it("cancels a redirect hop's body instead of leaving its socket trickling", async () => {
    const storage = makeStorage();
    storage.putPublicObject.mockResolvedValueOnce(undefined);
    let cancelled = false;
    const trickle = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([7]));
      },
      cancel() {
        cancelled = true;
      },
    });

    mockFetch
      .mockResolvedValueOnce({
        ...redirectResponse("https://lh3.googleusercontent.com/a/final"),
        body: trickle,
      })
      .mockResolvedValueOnce(
        streamingResponse(new Uint8Array([5]), { "content-type": "image/png" }),
      );

    const result = await new AvatarService(storage).storeFromExternalUrl(
      "u_1",
      "https://lh3.googleusercontent.com/a/redirect",
    );

    expect(cancelled).toBe(true);
    expect(result).toBe("https://cdn.test/avatars/u_1/uuid-1.png");
  });

  it("keeps following the chain when a redirect hop's body refuses to cancel", async () => {
    const storage = makeStorage();
    storage.putPublicObject.mockResolvedValueOnce(undefined);
    const broken = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([7]));
      },
      cancel() {
        throw new Error("the socket is already gone");
      },
    });

    mockFetch
      .mockResolvedValueOnce({
        ...redirectResponse("https://lh3.googleusercontent.com/a/final"),
        body: broken,
      })
      .mockResolvedValueOnce(
        streamingResponse(new Uint8Array([5]), { "content-type": "image/png" }),
      );

    const result = await new AvatarService(storage).storeFromExternalUrl(
      "u_1",
      "https://lh3.googleusercontent.com/a/redirect",
    );

    expect(result).toBe("https://cdn.test/avatars/u_1/uuid-1.png");
  });

  it("treats a redirect status carrying no location header as a dead end", async () => {
    const storage = makeStorage();
    mockFetch.mockResolvedValueOnce(streamingResponse(null, {}, 302));

    const result = await new AvatarService(storage).storeFromExternalUrl(
      "u_1",
      "https://lh3.googleusercontent.com/a/no-location",
    );

    expect(result).toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(storage.putPublicObject).not.toHaveBeenCalled();
  });

  it("treats an unparseable redirect location as a dead end rather than following it", async () => {
    const storage = makeStorage();
    mockFetch.mockResolvedValueOnce(redirectResponse("http://[unparseable"));

    const result = await new AvatarService(storage).storeFromExternalUrl(
      "u_1",
      "https://lh3.googleusercontent.com/a/bad-location",
    );

    expect(result).toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(storage.putPublicObject).not.toHaveBeenCalled();
  });
});

describe("AvatarService.remove", () => {
  it("clears the image and deletes the stored object when the user has an owned avatar", async () => {
    const storage = makeStorage();
    mockRepositories.user.findById.mockResolvedValueOnce({
      id: "u_1",
      image: "https://cdn.test/avatars/u_1/old.png",
    });
    storage.deletePublicObject.mockResolvedValueOnce(undefined);

    await new AvatarService(storage).remove("u_1");

    expect(mockRepositories.user.replaceImage).toHaveBeenCalledWith(
      "u_1",
      "https://cdn.test/avatars/u_1/old.png",
      null,
    );
    expect(storage.deletePublicObject).toHaveBeenCalledWith("avatars/u_1/old.png");
  });

  it("clears the image without deleting when there is no stored avatar", async () => {
    const storage = makeStorage();
    mockRepositories.user.findById.mockResolvedValueOnce({ id: "u_1", image: null });

    await new AvatarService(storage).remove("u_1");

    expect(mockRepositories.user.replaceImage).toHaveBeenCalledWith("u_1", null, null);
    expect(storage.deletePublicObject).not.toHaveBeenCalled();
  });

  it("clears the image without deleting when the stored image is not an owned avatar url", async () => {
    const storage = makeStorage();
    mockRepositories.user.findById.mockResolvedValueOnce({
      id: "u_1",
      image: "https://external.test/legacy.png",
    });

    await new AvatarService(storage).remove("u_1");

    expect(mockRepositories.user.replaceImage).toHaveBeenCalledWith(
      "u_1",
      "https://external.test/legacy.png",
      null,
    );
    expect(storage.deletePublicObject).not.toHaveBeenCalled();
  });

  it("reports a failed object delete to error tracking but still clears the image", async () => {
    const storage = makeStorage();
    mockRepositories.user.findById.mockResolvedValueOnce({
      id: "u_1",
      image: "https://cdn.test/avatars/u_1/old.png",
    });
    storage.deletePublicObject.mockRejectedValueOnce(new Error("r2 down"));

    await new AvatarService(storage).remove("u_1");

    expect(mockRepositories.user.replaceImage).toHaveBeenCalledWith(
      "u_1",
      "https://cdn.test/avatars/u_1/old.png",
      null,
    );
    expect(mockReportError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({
        extra: expect.objectContaining({ stage: "avatar-delete-object", userId: "u_1" }),
      }),
    );
  });
});

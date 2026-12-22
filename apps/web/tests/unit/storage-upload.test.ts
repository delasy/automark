import { httpStatus } from "@automark/shared/constants";
import { afterEach, describe, expect, it, vi } from "vitest";
import { putToStorage } from "../../src/lib/storage-upload";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("putToStorage", () => {
  it("PUTs the body with its content type and resolves on success", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: httpStatus.OK }));
    vi.stubGlobal("fetch", fetchMock);
    const body = new Blob(["hi"]);

    await expect(
      putToStorage("https://upload.example/x", body, "text/plain"),
    ).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledWith("https://upload.example/x", {
      body,
      headers: { "Content-Type": "text/plain" },
      method: "PUT",
      signal: undefined,
    });
  });

  it("rejects with the status when the upload fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: httpStatus.FORBIDDEN })),
    );

    await expect(
      putToStorage("https://upload.example/x", new Blob([]), "text/plain"),
    ).rejects.toThrow("Upload failed with status 403");
  });
});

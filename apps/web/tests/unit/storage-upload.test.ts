import { httpStatus } from "@huglead/shared/constants";
import { afterEach, describe, expect, it, vi } from "vitest";
import { putToStorage, uploadImage } from "../../src/lib/storage-upload";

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

describe("uploadImage", () => {
  const file = new File(["logo"], "logo.png", { type: "image/png" });
  const target = {
    publicUrl: "https://cdn.example/logos/1.png",
    uploadUrl: "https://upload.example/logos/1.png",
  };

  it("asks for a place, puts the file there, then confirms its address", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: httpStatus.OK }));
    vi.stubGlobal("fetch", fetchMock);
    const presign = vi.fn(async () => target);
    const confirm = vi.fn(async () => target.publicUrl);

    await expect(uploadImage({ file, mediaType: "image/png" }, { confirm, presign })).resolves.toBe(
      target.publicUrl,
    );
    expect(presign).toHaveBeenCalledWith({
      filename: "logo.png",
      mediaType: "image/png",
      sizeBytes: file.size,
    });
    expect(fetchMock).toHaveBeenCalledWith(
      target.uploadUrl,
      expect.objectContaining({ body: file, method: "PUT" }),
    );
    expect(confirm).toHaveBeenCalledWith({ publicUrl: target.publicUrl });
  });

  it("confirms nothing when the file did not arrive", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: httpStatus.FORBIDDEN })),
    );
    const confirm = vi.fn(async () => target.publicUrl);

    await expect(
      uploadImage({ file, mediaType: "image/png" }, { confirm, presign: async () => target }),
    ).rejects.toThrow("Upload failed with status 403");
    expect(confirm).not.toHaveBeenCalled();
  });
});

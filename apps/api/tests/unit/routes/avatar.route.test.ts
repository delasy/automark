import { OpenAPIHono } from "@hono/zod-openapi";
import { errors, httpStatus } from "@huglead/shared/constants";
import type {
  AvatarMutationResponse,
  AvatarPresignResponse,
  ErrorResponse,
} from "@huglead/shared/dtos";
import type { AvatarConfirmBody, AvatarPresignBody } from "@huglead/shared/validators";
import { HTTPException } from "hono/http-exception";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppEnv } from "../../../src/lib/factory.js";
import {
  avatarConfirmRoute,
  avatarDeleteRoute,
  avatarPresignRoute,
  makeAvatarConfirmHandler,
  makeAvatarDeleteHandler,
  makeAvatarPresignHandler,
} from "../../../src/routes/avatar.route.js";
import type { AvatarService } from "../../../src/services/avatar.service.js";
import {
  ImageMediaTypeError as AvatarObjectMediaTypeError,
  ImageMissingError as AvatarObjectMissingError,
  ImageTooLargeError as AvatarObjectTooLargeError,
  ImageUrlNotOwnedError as AvatarUrlNotOwnedError,
} from "../../../src/services/public-images.service.js";

const testUser = {
  id: "u_1",
  email: "alice@example.com",
  name: "Alice",
  emailVerified: true,
  createdAt: new Date("2026-04-01T00:00:00.000Z"),
  updatedAt: new Date("2026-04-01T00:00:00.000Z"),
  image: null,
};

function makeAvatarService() {
  return {
    presign: vi.fn<AvatarService["presign"]>(),
    confirm: vi.fn<AvatarService["confirm"]>(),
    remove: vi.fn<AvatarService["remove"]>(),
  };
}

interface Deps {
  avatarService: ReturnType<typeof makeAvatarService>;
}

function makeApp(deps: Deps) {
  const app = new OpenAPIHono<AppEnv>();

  app.use("*", async (c, next) => {
    c.set("user", testUser);
    c.set("session", null);
    await next();
  });

  app.openapi(avatarPresignRoute, makeAvatarPresignHandler(deps));
  app.openapi(avatarConfirmRoute, makeAvatarConfirmHandler(deps));
  app.openapi(avatarDeleteRoute, makeAvatarDeleteHandler(deps));

  app.onError((err, c) => {
    if (err instanceof HTTPException) {
      return c.json({ success: false, message: err.message }, err.status);
    }
    return c.json({ success: false, message: "unknown" }, httpStatus.INTERNAL_SERVER_ERROR);
  });

  return app;
}

function makeDeps(): Deps {
  return { avatarService: makeAvatarService() };
}

const presignBody: AvatarPresignBody = {
  filename: "me.png",
  mediaType: "image/png",
  sizeBytes: 1024,
};

function presign(app: ReturnType<typeof makeApp>, body: unknown) {
  return app.request("/api/users/avatar/presign", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function confirm(app: ReturnType<typeof makeApp>, body: unknown) {
  return app.request("/api/users/avatar", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function del(app: ReturnType<typeof makeApp>) {
  return app.request("/api/users/avatar", { method: "DELETE" });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("POST /api/users/avatar/presign", () => {
  it("returns 201 with the presign result for a valid authenticated request", async () => {
    const deps = makeDeps();
    deps.avatarService.presign.mockResolvedValueOnce({
      uploadUrl: "https://r2/put",
      publicUrl: "https://cdn.test/avatars/u_1/uuid.png",
    });

    const res = await presign(makeApp(deps), presignBody);

    expect(res.status).toBe(httpStatus.CREATED);
    const body = (await res.json()) as AvatarPresignResponse;
    expect(body.success).toBe(true);
    expect(body.data.uploadUrl).toBe("https://r2/put");
    expect(body.data.publicUrl).toBe("https://cdn.test/avatars/u_1/uuid.png");
    expect(deps.avatarService.presign).toHaveBeenCalledWith({
      userId: "u_1",
      request: presignBody,
    });
  });

  it("returns 400 for a disallowed media type", async () => {
    const deps = makeDeps();

    const res = await presign(makeApp(deps), { ...presignBody, mediaType: "image/gif" });

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
    expect(deps.avatarService.presign).not.toHaveBeenCalled();
  });

  it("returns 400 for a filename containing path separators", async () => {
    const deps = makeDeps();

    const res = await presign(makeApp(deps), { ...presignBody, filename: "../escape.png" });

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
  });
});

describe("POST /api/users/avatar", () => {
  const confirmBody: AvatarConfirmBody = { publicUrl: "https://cdn.test/avatars/u_1/uuid.png" };

  it("returns 200 with the new image url when the upload is confirmed", async () => {
    const deps = makeDeps();
    deps.avatarService.confirm.mockResolvedValueOnce("https://cdn.test/avatars/u_1/uuid.png");

    const res = await confirm(makeApp(deps), confirmBody);

    expect(res.status).toBe(httpStatus.OK);
    const body = (await res.json()) as AvatarMutationResponse;
    expect(body.success).toBe(true);
    expect(body.data.image).toBe("https://cdn.test/avatars/u_1/uuid.png");
    expect(deps.avatarService.confirm).toHaveBeenCalledWith(
      "u_1",
      "https://cdn.test/avatars/u_1/uuid.png",
    );
  });

  it.each([
    new AvatarUrlNotOwnedError(),
    new AvatarObjectMissingError(),
    new AvatarObjectTooLargeError(),
    new AvatarObjectMediaTypeError(),
  ])("returns 400 INVALID_DATA when confirm rejects with $name", async (error) => {
    const deps = makeDeps();
    deps.avatarService.confirm.mockRejectedValueOnce(error);

    const res = await confirm(makeApp(deps), confirmBody);

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
    const body = (await res.json()) as ErrorResponse;
    expect(body.message).toBe(errors.INVALID_DATA);
  });

  it("propagates an unexpected error as a 500", async () => {
    const deps = makeDeps();
    deps.avatarService.confirm.mockRejectedValueOnce(new Error("boom"));

    const res = await confirm(makeApp(deps), confirmBody);

    expect(res.status).toBe(httpStatus.INTERNAL_SERVER_ERROR);
  });

  it("returns 400 when the body url is invalid", async () => {
    const deps = makeDeps();

    const res = await confirm(makeApp(deps), { publicUrl: "not-a-url" });

    expect(res.status).toBe(httpStatus.BAD_REQUEST);
    expect(deps.avatarService.confirm).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/users/avatar", () => {
  it("returns 200 with a null image when the avatar is removed", async () => {
    const deps = makeDeps();
    deps.avatarService.remove.mockResolvedValueOnce(undefined);

    const res = await del(makeApp(deps));

    expect(res.status).toBe(httpStatus.OK);
    const body = (await res.json()) as AvatarMutationResponse;
    expect(body.success).toBe(true);
    expect(body.data.image).toBeNull();
    expect(deps.avatarService.remove).toHaveBeenCalledWith("u_1");
  });
});

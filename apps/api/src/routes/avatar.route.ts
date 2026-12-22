import { errors, httpStatus, time } from "@automark/shared/constants";
import {
  AvatarMutationResponseSchema,
  AvatarPresignResponseSchema,
  ErrorResponseSchema,
} from "@automark/shared/dtos";
import { AvatarConfirmBodySchema, AvatarPresignBodySchema } from "@automark/shared/validators";
import {
  AvatarObjectMediaTypeError,
  AvatarObjectMissingError,
  AvatarObjectTooLargeError,
  AvatarUrlNotOwnedError,
  type AvatarService,
} from "../services/avatar.service.js";
import type { AppEnv, RouteHandler } from "./route-common.js";
import { createRoute, HTTPException, requireUser, userLimiter } from "./route-common.js";

export interface AvatarRouteDeps {
  avatarService: Pick<AvatarService, "presign" | "confirm" | "remove">;
}

export const avatarPresignRoute = createRoute({
  method: "post",
  path: "/api/users/avatar/presign",
  middleware: [userLimiter(time.ONE_MINUTE, 30)],
  request: {
    body: {
      content: { "application/json": { schema: AvatarPresignBodySchema } },
      required: true,
    },
  },
  responses: {
    [httpStatus.CREATED]: {
      content: { "application/json": { schema: AvatarPresignResponseSchema } },
      description: "Presigned upload target for the avatar",
    },
    [httpStatus.BAD_REQUEST]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Invalid body or disallowed media type / size",
    },
    [httpStatus.UNAUTHORIZED]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Not authenticated",
    },
  },
});

export const avatarConfirmRoute = createRoute({
  method: "post",
  path: "/api/users/avatar",
  middleware: [userLimiter(time.ONE_MINUTE, 30)],
  request: {
    body: {
      content: { "application/json": { schema: AvatarConfirmBodySchema } },
      required: true,
    },
  },
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: AvatarMutationResponseSchema } },
      description: "Avatar set to the uploaded object",
    },
    [httpStatus.BAD_REQUEST]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Invalid body, the upload was never completed, or it is not an allowed image",
    },
    [httpStatus.UNAUTHORIZED]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Not authenticated",
    },
  },
});

export const avatarDeleteRoute = createRoute({
  method: "delete",
  path: "/api/users/avatar",
  middleware: [userLimiter(time.ONE_MINUTE, 30)],
  responses: {
    [httpStatus.OK]: {
      content: { "application/json": { schema: AvatarMutationResponseSchema } },
      description: "Avatar cleared back to initials",
    },
    [httpStatus.UNAUTHORIZED]: {
      content: { "application/json": { schema: ErrorResponseSchema } },
      description: "Not authenticated",
    },
  },
});

export function makeAvatarPresignHandler(
  deps: AvatarRouteDeps,
): RouteHandler<typeof avatarPresignRoute, AppEnv> {
  return async (c) => {
    const user = requireUser(c);
    const request = c.req.valid("json");

    const result = await deps.avatarService.presign({ userId: user.id, request });

    return c.json(
      {
        success: true as const,
        data: { uploadUrl: result.uploadUrl, publicUrl: result.publicUrl },
      },
      httpStatus.CREATED,
    );
  };
}

export function makeAvatarConfirmHandler(
  deps: AvatarRouteDeps,
): RouteHandler<typeof avatarConfirmRoute, AppEnv> {
  return async (c) => {
    const user = requireUser(c);
    const { publicUrl } = c.req.valid("json");

    try {
      const image = await deps.avatarService.confirm(user.id, publicUrl);
      return c.json({ success: true as const, data: { image } }, httpStatus.OK);
    } catch (err) {
      if (
        err instanceof AvatarUrlNotOwnedError ||
        err instanceof AvatarObjectMissingError ||
        err instanceof AvatarObjectTooLargeError ||
        err instanceof AvatarObjectMediaTypeError
      ) {
        throw new HTTPException(httpStatus.BAD_REQUEST, { message: errors.INVALID_DATA });
      }

      throw err;
    }
  };
}

export function makeAvatarDeleteHandler(
  deps: AvatarRouteDeps,
): RouteHandler<typeof avatarDeleteRoute, AppEnv> {
  return async (c) => {
    const user = requireUser(c);
    await deps.avatarService.remove(user.id);

    return c.json({ success: true as const, data: { image: null } }, httpStatus.OK);
  };
}

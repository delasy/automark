import { errors, httpStatus } from "@automark/shared/constants";
import { toErrorResponseDto } from "@automark/shared/dtos";
import type { Hook } from "@hono/zod-openapi";
import type { AppEnv } from "./factory.js";

export const validationDefaultHook: Hook<unknown, AppEnv, string, Response | undefined> = (
  result,
  c,
) => {
  if (result.success) {
    return;
  }

  return c.json(toErrorResponseDto(errors.INVALID_DATA, result.error), httpStatus.BAD_REQUEST);
};

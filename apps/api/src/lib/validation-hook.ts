import type { Hook } from "@hono/zod-openapi";
import { errors, httpStatus } from "@huglead/shared/constants";
import { toErrorResponseDto } from "@huglead/shared/dtos";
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

import { errors, httpStatus } from "@automark/shared/constants";
import type { ErrorResponse } from "@automark/shared/dtos";
import { toErrorResponseDto, toPlanLimitReachedResponseDto } from "@automark/shared/dtos";
import type { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { ZodError } from "zod";
import { PlanLimitReachedError } from "../services/team-plan.service.js";
import { reportError } from "./error-reporting.js";

const MALFORMED_JSON_MESSAGE = "Malformed JSON in request body";

function isMalformedJsonBody(err: HTTPException): boolean {
  return err.status === httpStatus.BAD_REQUEST && err.message === MALFORMED_JSON_MESSAGE;
}

function malformedJsonError(): ZodError {
  return new ZodError([{ code: "custom", path: [], message: MALFORMED_JSON_MESSAGE }]);
}

interface ErrorReply {
  status: ContentfulStatusCode;
  body: ErrorResponse;
}

function errorReplyFor(err: Error): ErrorReply {
  if (err instanceof PlanLimitReachedError) {
    return {
      status: httpStatus.CONFLICT,
      body: toPlanLimitReachedResponseDto(err.plan, err.scheduledDowngrade),
    };
  }

  if (err instanceof HTTPException && isMalformedJsonBody(err)) {
    return {
      status: httpStatus.BAD_REQUEST,
      body: toErrorResponseDto(errors.INVALID_DATA, malformedJsonError()),
    };
  }

  if (err instanceof HTTPException) {
    const code = err.message || errors.INTERNAL_SERVER_ERROR;

    return { status: err.status as ContentfulStatusCode, body: toErrorResponseDto(code) };
  }

  if (err instanceof ZodError) {
    return { status: httpStatus.BAD_REQUEST, body: toErrorResponseDto(errors.INVALID_DATA, err) };
  }

  return {
    status: httpStatus.INTERNAL_SERVER_ERROR,
    body: toErrorResponseDto(errors.INTERNAL_SERVER_ERROR),
  };
}

export function applyErrorHandler<E extends { Variables: object }>(target: Hono<E>): void {
  target.onError((err, c) => {
    const { status, body } = errorReplyFor(err);

    if (status >= httpStatus.INTERNAL_SERVER_ERROR) {
      reportError(err);
    }

    return c.json(body, status);
  });
}

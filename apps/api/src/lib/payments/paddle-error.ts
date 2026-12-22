import { errors, httpStatus } from "@automark/shared/constants";
import { HTTPException } from "hono/http-exception";
import { reportError } from "../error-reporting.js";
import { PaddleProviderError } from "./paddle-provider.js";

export function toPaddleHttpError(err: unknown, phase: string): HTTPException {
  if (err instanceof PaddleProviderError && err.kind === "payment_declined") {
    return new HTTPException(httpStatus.PAYMENT_REQUIRED, { message: errors.PAYMENT_DECLINED });
  }

  if (err instanceof PaddleProviderError) {
    reportError(err, { extra: { phase: `${phase}_paddle`, kind: err.kind } });
    return new HTTPException(httpStatus.BAD_GATEWAY, {
      message: errors.PAYMENT_PROVIDER_UNAVAILABLE,
    });
  }

  if (err instanceof HTTPException) {
    return err;
  }

  reportError(err, { extra: { phase: `${phase}_unexpected` } });
  return new HTTPException(httpStatus.INTERNAL_SERVER_ERROR, {
    message: errors.INTERNAL_SERVER_ERROR,
  });
}

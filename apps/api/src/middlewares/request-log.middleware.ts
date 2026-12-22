import { httpStatus } from "@automark/shared/constants";
import { ErrorResponseSchema } from "@automark/shared/dtos";
import { readJsonBodyOrNull } from "@automark/shared/utils";
import type { Context } from "hono";
import { routePath } from "hono/route";
import { env } from "../env.js";
import { setErrorTags } from "../lib/error-reporting.js";
import { type AppEnv, factory } from "../lib/factory.js";
import { RequestTiming, runWithRequestTiming } from "../lib/request-timing.js";

const JSON_CONTENT_TYPE = "application/json";

const SLOW_REQUEST_TIMING = "slow request";

function isQuietSuccess(c: Context<AppEnv>): boolean {
  return c.res.status < httpStatus.BAD_REQUEST && c.req.method === "OPTIONS";
}

async function errorCodeOf(res: Response): Promise<string | undefined> {
  if (res.status < httpStatus.BAD_REQUEST) {
    return undefined;
  }

  if (!(res.headers.get("Content-Type") ?? "").startsWith(JSON_CONTENT_TYPE)) {
    return undefined;
  }

  return ErrorResponseSchema.safeParse(await readJsonBodyOrNull(res.clone())).data?.message;
}

function actorFields(c: Context<AppEnv>): Record<string, string> {
  const userId = c.var.user?.id;

  return userId === undefined ? {} : { userId };
}

export const requestLog = factory.createMiddleware(async (c, next) => {
  const { requestId } = c.var;
  const timing = new RequestTiming();

  setErrorTags({ request_id: requestId });

  await runWithRequestTiming(timing, next);

  const totalMs = timing.elapsedMs();

  if (isQuietSuccess(c)) {
    return;
  }

  const timed = totalMs >= env.SLOW_REQUEST_LOG_MS;
  const error = await errorCodeOf(c.res);

  console.log(
    JSON.stringify({
      message: "request",
      ...(timed
        ? {
            timing: SLOW_REQUEST_TIMING,
            route: routePath(c),
            ...timing.stageFields(),
          }
        : {}),
      ...timing.lineFields,
      ...actorFields(c),
      requestId,
      method: c.req.method,
      path: c.req.path,
      status: c.res.status,
      ms: Math.round(totalMs),
      ...(error === undefined ? {} : { error }),
    }),
  );
});

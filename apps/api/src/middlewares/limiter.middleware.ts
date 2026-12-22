import { errors, httpStatus, storageKeys, time } from "@automark/shared/constants";
import { toErrorResponseDto } from "@automark/shared/dtos";
import type { Context, MiddlewareHandler } from "hono";
import { rateLimiter } from "hono-rate-limiter";
import { getConnInfo } from "hono/cloudflare-workers";
import { routePath } from "hono/route";
import { bindings, RATE_LIMIT_BINDING_NAMES, type RateLimitBindingName } from "../bindings.js";
import { rateLimiter as rateLimiterConstants } from "../constants/rate-limiter.constant.js";
import { env } from "../env.js";
import { reportError } from "../lib/error-reporting.js";
import type { AppEnv } from "../lib/factory.js";
import { factory } from "../lib/factory.js";
import { DurableObjectRateLimitStore, type RateLimitInfo } from "../lib/rate-limit-store.js";

interface LimiterHelperOptions {
  failClosed?: boolean;
}

interface LimiterWindow {
  windowMs: number;
  limit: number;
}

interface LimiterKey {
  keyGenerator: (c: Context<AppEnv>) => string;
}

type LimiterOptions = LimiterWindow & LimiterKey & LimiterHelperOptions;

const passthrough = factory.createMiddleware(async (_c, next) => {
  await next();
});

const LIMITER_SUBJECT_MAX_BYTES = 1_024;
const utf8 = new TextEncoder();

const BINDING_PERIODS_SECONDS = [10, 60] as const;

const RATE_LIMIT_BINDINGS: ReadonlySet<string> = new Set(RATE_LIMIT_BINDING_NAMES);

function isRateLimitBindingName(name: string): name is RateLimitBindingName {
  return RATE_LIMIT_BINDINGS.has(name);
}

function routeScope(c: Context<AppEnv>): string {
  const method = c.req.method.toUpperCase();

  return `${method === "HEAD" ? "GET" : method} ${routePath(c)}`;
}

function capSubject(subject: string): string {
  return subject.slice(0, utf8.encodeInto(subject, new Uint8Array(LIMITER_SUBJECT_MAX_BYTES)).read);
}

function scopedLimiterKey(subject: string, scope: string): string {
  return `${capSubject(subject)}${storageKeys.rateLimitKeyDelimiter}${scope}`;
}

function limiterKey(c: Context<AppEnv>, opts: LimiterKey): string {
  return scopedLimiterKey(opts.keyGenerator(c), routeScope(c));
}

interface RateLimitReport {
  limit: number;
  windowMs: number;
  remaining: number;
  resetAt: number;
}

function secondsUntil(resetAt: number): number {
  return Math.max(1, Math.ceil((resetAt - Date.now()) / time.ONE_SECOND));
}

const RATE_LIMIT_POLICY_NAME = '"default"';

function setRateLimitHeaders(c: Context<AppEnv>, report: RateLimitReport, refused: boolean): void {
  const name = RATE_LIMIT_POLICY_NAME;
  const resetSeconds = secondsUntil(report.resetAt);
  const available = refused ? 0 : Math.max(report.remaining, 0);

  c.header(
    "RateLimit-Policy",
    `${name};q=${String(report.limit)};w=${String(Math.ceil(report.windowMs / time.ONE_SECOND))}`,
  );
  c.header("RateLimit", `${name};a=${String(available)};w=${String(resetSeconds)}`);

  if (refused) {
    c.header("Retry-After", String(resetSeconds));
  }
}

function windowReport(opts: LimiterWindow, hits: RateLimitInfo | null): RateLimitReport {
  return {
    limit: opts.limit,
    windowMs: opts.windowMs,
    remaining: hits === null ? 0 : opts.limit - hits.totalHits,
    resetAt: hits?.resetTime?.getTime() ?? Date.now() + opts.windowMs,
  };
}

function tooManyRequests(c: Context<AppEnv>): Response {
  return c.json(toErrorResponseDto(errors.TOO_MANY_REQUESTS), httpStatus.TOO_MANY_REQUESTS);
}

function refuseUncounted(c: Context<AppEnv>, opts: LimiterWindow): Response {
  setRateLimitHeaders(c, windowReport(opts, null), true);

  return tooManyRequests(c);
}

function bindingNameFor(limit: number, periodSeconds: number): RateLimitBindingName {
  const name = `RATE_LIMIT_${String(limit)}_PER_${String(periodSeconds)}S`;

  if (!isRateLimitBindingName(name)) {
    throw new Error(`no ratelimits binding ${name} in wrangler.jsonc for this limiter`);
  }

  return name;
}

function rateLimitBindingName(opts: LimiterOptions): RateLimitBindingName | null {
  for (const periodSeconds of BINDING_PERIODS_SECONDS) {
    const periodMs = periodSeconds * time.ONE_SECOND;

    if (opts.windowMs <= periodMs && periodMs % opts.windowMs === 0) {
      return bindingNameFor(opts.limit * (periodMs / opts.windowMs), periodSeconds);
    }
  }

  return null;
}

function bindingLimiter(
  opts: LimiterOptions,
  name: RateLimitBindingName,
): MiddlewareHandler<AppEnv> {
  return rateLimiter<AppEnv>({
    binding: () => bindings[name],
    keyGenerator: (c) => limiterKey(c, opts),
    handler: (c) => refuseUncounted(c, opts),
  });
}

function storeLimiter(opts: LimiterOptions): MiddlewareHandler<AppEnv> {
  const store = new DurableObjectRateLimitStore();
  store.init({ windowMs: opts.windowMs });

  return factory.createMiddleware(async (c, next): Promise<Response | void> => {
    const hits = await store.increment(limiterKey(c, opts));
    const refused = hits.totalHits > opts.limit;
    setRateLimitHeaders(c, windowReport(opts, hits), refused);

    if (refused) {
      return tooManyRequests(c);
    }

    await next();
  });
}

function buildLimiter(opts: LimiterOptions): MiddlewareHandler<AppEnv> {
  if (env.E2E) {
    return passthrough;
  }

  const failClosed = opts.failClosed === true;
  const bindingName = failClosed ? null : rateLimitBindingName(opts);
  let inner: MiddlewareHandler<AppEnv> | null = null;

  const getInner = (): MiddlewareHandler<AppEnv> => {
    inner ??= bindingName === null ? storeLimiter(opts) : bindingLimiter(opts, bindingName);
    return inner;
  };

  return factory.createMiddleware(async (c, next) => {
    try {
      return await getInner()(c, next);
    } catch (err) {
      reportError(err, { extra: { stage: "rate-limiter-store" } });

      if (failClosed) {
        return refuseUncounted(c, opts);
      }

      await next();
    }
  });
}

export function clientIp(c: Context<AppEnv>): string {
  try {
    return getConnInfo(c).remote.address ?? rateLimiterConstants.UNKNOWN_CLIENT_IP;
  } catch (err) {
    reportError(err, { extra: { stage: "client-ip-resolve" } });
    return rateLimiterConstants.UNKNOWN_CLIENT_IP;
  }
}

export function ipLimiter(
  windowMs: number,
  limit: number,
  opts?: LimiterHelperOptions,
): MiddlewareHandler<AppEnv> {
  return buildLimiter({ windowMs, limit, keyGenerator: (c) => clientIp(c), ...opts });
}

function userSubject(c: Context<AppEnv>): string {
  return c.get("user")?.id ?? clientIp(c);
}

export function userLimiter(
  windowMs: number,
  limit: number,
  opts?: LimiterHelperOptions,
): MiddlewareHandler<AppEnv> {
  return buildLimiter({ windowMs, limit, keyGenerator: userSubject, ...opts });
}

const SENSITIVE_AUTH_ENDPOINTS: readonly string[] = [
  "/change-email",
  "/login-method",
  "/request-password-reset",
  "/send-verification-email",
  "/sign-in/email",
  "/sign-in/magic-link",
  "/sign-up/email",
];

const AUTH_STRICT_WINDOW_MS = time.FIFTEEN_MINUTES;
const AUTH_STRICT_LIMIT = 10;
const AUTH_BASELINE_WINDOW_MS = time.ONE_MINUTE;
const AUTH_BASELINE_LIMIT = 60;

function isSensitiveAuthPath(path: string): boolean {
  return SENSITIVE_AUTH_ENDPOINTS.some((endpoint) => path.endsWith(endpoint));
}

export function authLimiter(): MiddlewareHandler<AppEnv> {
  if (env.E2E) {
    return passthrough;
  }

  const strict = buildLimiter({
    windowMs: AUTH_STRICT_WINDOW_MS,
    limit: AUTH_STRICT_LIMIT,
    keyGenerator: (c) => `${clientIp(c)} ${c.req.path}`,
    failClosed: true,
  });

  const baseline = buildLimiter({
    windowMs: AUTH_BASELINE_WINDOW_MS,
    limit: AUTH_BASELINE_LIMIT,
    keyGenerator: (c) => `${clientIp(c)} ${c.req.path}`,
    failClosed: true,
  });

  return factory.createMiddleware(async (c, next) => {
    const limiter = isSensitiveAuthPath(c.req.path) ? strict : baseline;
    return limiter(c, next);
  });
}

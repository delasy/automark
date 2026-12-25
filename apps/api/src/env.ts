import { parseEnv } from "@huglead/db";
import { ERROR_ENVIRONMENTS } from "@huglead/shared/error-tracking";
import * as z from "zod";

const TURNSTILE_TEST_SECRETS: ReadonlySet<string> = new Set([
  "1x0000000000000000000000000000000AA",
  "2x0000000000000000000000000000000AA",
  "3x0000000000000000000000000000000AA",
]);

const PRODUCT_ID_PLACEHOLDER = "pro_...";

const optionalTrimmedUrl = () =>
  z
    .string()
    .transform((v) => (v.trim() === "" ? undefined : v.trim().replace(/\/+$/, "")))
    .pipe(z.url().optional())
    .optional();

const optionalTrimmedString = () =>
  z
    .string()
    .transform((value) => (value.trim() === "" ? undefined : value.trim()))
    .pipe(z.string().min(1).optional())
    .optional();

const schema = z
  .object({
    APIFY_TOKEN: optionalTrimmedString(),
    APP_ENV: z.enum(ERROR_ENVIRONMENTS).default("development"),
    APP_URL: z.url(),
    BASE_URL: z.url(),
    BETTER_AUTH_SECRET: z.string().min(32),
    CDN_URL: z.url(),
    CONTEXT_DEV_API_KEY: optionalTrimmedString(),
    COOKIE_DOMAIN: z.string().min(1),
    CORS_ORIGIN: z
      .string()
      .min(1)
      .transform((it) => {
        return it
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
      })
      .refine((origins) => origins.length > 0 && !origins.includes("*"), {
        error: "CORS_ORIGIN must be explicit origins; '*' is unsafe with credentialed CORS",
      }),
    GOOGLE_OAUTH_CLIENT_ID: optionalTrimmedString(),
    GOOGLE_OAUTH_CLIENT_SECRET: optionalTrimmedString(),
    E2E: z
      .enum(["true", "false"])
      .default("false")
      .transform((it) => it === "true"),
    MCP_BASE_URL: optionalTrimmedUrl(),
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
    OPENROUTER_API_KEY: optionalTrimmedString(),
    PADDLE_API_KEY: z
      .string()
      .transform((v) => (v.trim() === "" ? undefined : v))
      .pipe(z.string().min(1).optional())
      .optional(),
    PADDLE_ENVIRONMENT: z.enum(["sandbox", "production"]).default("sandbox"),
    PADDLE_ORGANIZATION_PLAN_PRODUCT_ID: z
      .string()
      .transform((v) => (v.trim() === "" ? undefined : v))
      .pipe(z.string().min(1).optional())
      .optional(),
    PADDLE_TEAM_PLAN_PRODUCT_ID: optionalTrimmedString(),
    PADDLE_WEBHOOK_SECRET: z
      .string()
      .transform((v) => (v.trim() === "" ? undefined : v))
      .pipe(z.string().min(1).optional())
      .optional(),
    POSTHOG_KEY: z
      .string()
      .transform((value) => (value.trim() === "" ? undefined : value))
      .pipe(
        z
          .string()
          .regex(/^phc_[A-Za-z0-9]+$/)
          .optional(),
      )
      .optional(),
    RELEASE: optionalTrimmedString(),
    R2_ACCOUNT_ID: z.string().min(1),
    R2_ENDPOINT: optionalTrimmedUrl(),
    R2_FORCE_PATH_STYLE: z
      .enum(["true", "false"])
      .default("false")
      .transform((it) => it === "true"),
    R2_PUBLIC_ACCESS_KEY_ID: z.string().min(1),
    R2_PUBLIC_BUCKET: z.string().min(1),
    R2_PUBLIC_SECRET_ACCESS_KEY: z.string().min(1),
    RESEND_API_KEY: z
      .string()
      .transform((value) => (value.trim() === "" ? undefined : value))
      .pipe(z.string().min(1).optional())
      .optional(),
    SLOW_REQUEST_LOG_MS: z.coerce.number().int().nonnegative().default(1000),
    SOCIALDATA_API_KEY: optionalTrimmedString(),
    TREG_TOKEN: optionalTrimmedString(),
    TURNSTILE_SECRET_KEY: z.string().min(1),
    WEBHOOK_SECRET: optionalTrimmedString(),
  })
  .refine(
    (env) => env.NODE_ENV !== "production" || !TURNSTILE_TEST_SECRETS.has(env.TURNSTILE_SECRET_KEY),
    {
      path: ["TURNSTILE_SECRET_KEY"],
      message: "Cloudflare Turnstile test secret keys are not allowed in production",
    },
  )
  .refine((env) => env.NODE_ENV !== "production" || !env.E2E, {
    path: ["E2E"],
    message: "E2E=true is not allowed in production",
  })
  .refine((env) => env.NODE_ENV !== "production" || env.R2_ENDPOINT === undefined, {
    path: ["R2_ENDPOINT"],
    message: "R2_ENDPOINT is test-only and not allowed in production",
  })
  .refine((env) => env.NODE_ENV !== "production" || !env.R2_FORCE_PATH_STYLE, {
    path: ["R2_FORCE_PATH_STYLE"],
    message: "R2_FORCE_PATH_STYLE=true is test-only and not allowed in production",
  })
  .transform(({ PADDLE_TEAM_PLAN_PRODUCT_ID: formerProductId, ...env }) => {
    const productId = env.PADDLE_ORGANIZATION_PLAN_PRODUCT_ID;

    return {
      ...env,
      MCP_BASE_URL: env.MCP_BASE_URL ?? env.BASE_URL,
      PADDLE_ORGANIZATION_PLAN_PRODUCT_ID:
        productId === undefined || productId === PRODUCT_ID_PLACEHOLDER
          ? (formerProductId ?? productId)
          : productId,
    };
  });

export const env = parseEnv(schema, process.env);

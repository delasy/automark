import "../lib/zod-config";

import { ERROR_ENVIRONMENTS } from "@automark/shared/error-tracking";
import * as z from "zod";

const clientSchema = z.object({
  NEXT_PUBLIC_API_URL: z.url(),
  NEXT_PUBLIC_APP_ENV: z.enum(ERROR_ENVIRONMENTS).default("development"),
  NEXT_PUBLIC_APP_URL: z.url(),
  NEXT_PUBLIC_CDN_URL: z.url(),
  NEXT_PUBLIC_GTM_CONTAINER_ID: z
    .string()
    .regex(/^GTM-[A-Z0-9]+$/)
    .optional(),
  NEXT_PUBLIC_PADDLE_CLIENT_TOKEN: z.string().optional(),
  NEXT_PUBLIC_PADDLE_ENVIRONMENT: z.enum(["sandbox", "production"]).default("sandbox"),
  NEXT_PUBLIC_POSTHOG_KEY: z
    .union([z.literal("").transform(() => undefined), z.string().regex(/^phc_[A-Za-z0-9]+$/)])
    .optional(),
  NEXT_PUBLIC_RELEASE: z
    .union([z.literal("").transform(() => undefined), z.string().min(1)])
    .optional(),
  NEXT_PUBLIC_TAG_GATEWAY_PATH: z
    .string()
    .regex(/^\/?[\w-]+(?:\/[\w-]+)*\/?$/)
    .optional(),
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: z.string().min(1),
});

const raw = {
  NEXT_PUBLIC_API_URL: process.env["NEXT_PUBLIC_API_URL"],
  NEXT_PUBLIC_APP_ENV: process.env["NEXT_PUBLIC_APP_ENV"],
  NEXT_PUBLIC_APP_URL: process.env["NEXT_PUBLIC_APP_URL"],
  NEXT_PUBLIC_CDN_URL: process.env["NEXT_PUBLIC_CDN_URL"],
  NEXT_PUBLIC_GTM_CONTAINER_ID: process.env["NEXT_PUBLIC_GTM_CONTAINER_ID"],
  NEXT_PUBLIC_PADDLE_CLIENT_TOKEN: process.env["NEXT_PUBLIC_PADDLE_CLIENT_TOKEN"],
  NEXT_PUBLIC_PADDLE_ENVIRONMENT: process.env["NEXT_PUBLIC_PADDLE_ENVIRONMENT"],
  NEXT_PUBLIC_POSTHOG_KEY: process.env["NEXT_PUBLIC_POSTHOG_KEY"],
  NEXT_PUBLIC_RELEASE: process.env["NEXT_PUBLIC_RELEASE"],
  NEXT_PUBLIC_TAG_GATEWAY_PATH: process.env["NEXT_PUBLIC_TAG_GATEWAY_PATH"],
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: process.env["NEXT_PUBLIC_TURNSTILE_SITE_KEY"],
};

const parsed = clientSchema.safeParse(raw);

if (!parsed.success) {
  console.error("Invalid client environment variables:", z.treeifyError(parsed.error));
  throw new Error("Invalid client environment variables");
}

export const clientEnv = parsed.data;

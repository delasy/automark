import * as z from "zod";
import { parseEnv } from "./parse-env.js";

const optionalEnvString = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().min(1).optional(),
);

export const REMOTE_D1_VARIABLES = [
  "CLOUDFLARE_ACCOUNT_ID",
  "CLOUDFLARE_D1_TOKEN",
  "CLOUDFLARE_DATABASE_ID",
] as const;

export type RemoteD1Variable = (typeof REMOTE_D1_VARIABLES)[number];

export type RemoteD1Values = Partial<Record<RemoteD1Variable, string>>;

export function missingRemoteD1Variables(values: RemoteD1Values): RemoteD1Variable[] {
  return REMOTE_D1_VARIABLES.filter((name) => values[name] === undefined);
}

export function anyRemoteD1VariableSet(values: RemoteD1Values): boolean {
  return REMOTE_D1_VARIABLES.some((name) => values[name] !== undefined);
}

export const databaseEnvSchema = z
  .object({
    CLOUDFLARE_ACCOUNT_ID: optionalEnvString,
    CLOUDFLARE_D1_TOKEN: optionalEnvString,
    CLOUDFLARE_DATABASE_ID: optionalEnvString,
    LOCAL_D1_PERSIST_PATH: optionalEnvString,
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  })
  .superRefine((value, context) => {
    const missing = missingRemoteD1Variables(value);

    if (missing.length !== 0 && missing.length !== REMOTE_D1_VARIABLES.length) {
      context.addIssue({
        code: "custom",
        message: `${missing.join(", ")} missing; ${REMOTE_D1_VARIABLES.join(", ")} must be set together`,
      });
    }
  });

export const env = parseEnv(databaseEnvSchema, process.env);

const scriptUrlsSchema = z.object({
  APP_URL: z.url(),
  BASE_URL: z.url(),
});

export interface ScriptUrls {
  appUrl: string;
  baseUrl: string;
}

export function requireScriptUrls(): ScriptUrls {
  const parsed = scriptUrlsSchema.safeParse(process.env);

  if (!parsed.success) {
    throw new Error("BASE_URL and APP_URL must be set in apps/api/.env");
  }

  return { appUrl: parsed.data.APP_URL, baseUrl: parsed.data.BASE_URL };
}

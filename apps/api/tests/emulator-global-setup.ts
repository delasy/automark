import type { TestProject } from "vitest/node";
import * as z from "zod";
import { startAwsEmulator } from "./helpers/emulators/aws-seed.js";
import {
  EMULATED_GOOGLE_CLIENT_ID,
  EMULATED_GOOGLE_CLIENT_SECRET,
  type EmulatorContext,
} from "./helpers/emulators/context.js";
import { startGoogleEmulator } from "./helpers/emulators/google-seed.js";
import { startResendEmulator } from "./helpers/emulators/resend-seed.js";

const SeedEnvSchema = z.object({
  BASE_URL: z.url(),
  R2_PUBLIC_BUCKET: z.string().min(1),
});

type SeedEnv = z.infer<typeof SeedEnvSchema>;

interface Closable {
  close(): Promise<void>;
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

async function closeEach(running: readonly Closable[]): Promise<unknown[]> {
  const results = await Promise.allSettled(running.map((server) => server.close()));

  return results.flatMap((result) => (result.status === "rejected" ? [result.reason] : []));
}

async function startNamed<Started>(label: string, start: () => Promise<Started>): Promise<Started> {
  try {
    return await start();
  } catch (err) {
    throw new Error(`The ${label} failed to start: ${messageOf(err)}`, { cause: err });
  }
}

async function startEmulatorSet(
  env: SeedEnv,
  closeOnTeardown: Closable[],
): Promise<EmulatorContext> {
  const google = await startNamed("google emulator", () =>
    startGoogleEmulator({
      apiBaseUrl: env.BASE_URL,
      clientId: EMULATED_GOOGLE_CLIENT_ID,
      clientSecret: EMULATED_GOOGLE_CLIENT_SECRET,
    }),
  );
  closeOnTeardown.push(google.emulator);

  const resend = await startNamed("resend emulator", () => startResendEmulator());
  closeOnTeardown.push(resend.emulator);

  const aws = await startNamed("aws emulator", () =>
    startAwsEmulator({ publicBucket: env.R2_PUBLIC_BUCKET }),
  );
  closeOnTeardown.push(aws.emulator);

  return { google: google.context, resend: resend.context, aws: aws.context };
}

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const parsedEnv = SeedEnvSchema.safeParse(project.config.env);

  if (!parsedEnv.success) {
    throw new Error(`The emulator seeds need the api's .env values: ${parsedEnv.error.message}`);
  }

  const env = parsedEnv.data;
  const running: Closable[] = [];

  try {
    const sets: EmulatorContext[] = [];

    for (let pool = 0; pool < project.config.maxWorkers; pool += 1) {
      sets.push(await startEmulatorSet(env, running));
    }

    project.provide("emulators", sets);
  } catch (err) {
    const closeFailures = await closeEach(running);

    throw closeFailures.length > 0
      ? new AggregateError([err, ...closeFailures], messageOf(err))
      : err;
  }

  return async () => {
    const closeFailures = await closeEach(running);

    if (closeFailures.length > 0) {
      throw new AggregateError(closeFailures, "Closing the emulators failed");
    }
  };
}

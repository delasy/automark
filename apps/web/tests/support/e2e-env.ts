import { e2e, time } from "@huglead/shared/constants";
import { availableParallelism } from "node:os";
import * as z from "zod";

const E2eEnvSchema = z.object({
  CI: z.string().optional(),
  E2E_OTHER_BROWSERS: z.string().optional(),
  E2E_WORKERS: z.string().optional(),
});

const e2eEnv = E2eEnvSchema.parse(process.env);

const defaultWorkerCount = 2;
const maxWorkerCount = e2e.TEST_USERS.length;

const WorkerCountSchema = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(z.int().min(1).max(maxWorkerCount));

function resolveCiWorkerCount(override: string | undefined): number {
  if (override === undefined) {
    return Math.min(availableParallelism(), maxWorkerCount);
  }

  const parsed = WorkerCountSchema.safeParse(override);

  if (!parsed.success) {
    throw new Error(
      `E2E_WORKERS must be a whole number from 1 to ${maxWorkerCount}, got "${override}".`,
    );
  }

  return parsed.data;
}

export const EXPECT_TIMEOUT_MS = time.FIFTEEN_SECONDS;

export const isCI = e2eEnv.CI !== undefined && e2eEnv.CI !== "";

export const runsOtherBrowsers = Boolean(e2eEnv.E2E_OTHER_BROWSERS);

export const maxFailures = isCI ? 10 : 0;

export const workerCount = isCI ? resolveCiWorkerCount(e2eEnv.E2E_WORKERS) : defaultWorkerCount;

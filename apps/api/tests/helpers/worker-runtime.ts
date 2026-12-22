import type { ExecutionContext, ScheduledController } from "@cloudflare/workers-types";
import type { WorkerBindings } from "../../src/bindings.js";
import { env, executionContext, settleBackgroundWork } from "./cloudflare-workers.js";
import { reconnectDatabase, warmDatabase } from "./warm-database.js";

interface WorkerEntry {
  scheduled?: (
    controller: ScheduledController,
    env: WorkerBindings,
    ctx: ExecutionContext,
  ) => void | Promise<void>;
}

export async function loadWorker(): Promise<WorkerEntry> {
  await warmDatabase();
  const entry = await import("../../src/index.js");
  await reconnectDatabase();

  return entry.default;
}

export async function runScheduled(worker: WorkerEntry, cron: string): Promise<void> {
  if (worker.scheduled === undefined) {
    throw new Error("The worker exports no scheduled handler");
  }

  const controller: ScheduledController = {
    cron,
    scheduledTime: Date.now(),
    noRetry: () => undefined,
  };

  try {
    await worker.scheduled(controller, env, executionContext());
  } finally {
    await settleBackgroundWork();
  }
}

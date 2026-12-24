import type {
  ExecutionContext,
  ExportedHandler,
  MessageBatch,
  ScheduledController,
} from "@cloudflare/workers-types";
import { useD1Binding } from "@huglead/db";
import { bindings, type WorkerBindings } from "./bindings.js";
import { reportError, withErrorScope } from "./lib/error-reporting.js";
import { once } from "./lib/once.js";

useD1Binding(bindings.DB);

function inReportedScope<T>(op: string, run: () => Promise<T>): Promise<T> {
  return withErrorScope(async () => {
    try {
      return await run();
    } catch (err) {
      reportError(err, { extra: { op } });
      throw err;
    }
  });
}

const loadApp = once(async () => (await import("./app.js")).app);

const loadCron = once(async () => (await import("./cron.js")).runCron);

const loadConsumer = once(async () => (await import("./engine/consumer.js")).consumeEngineBatch);

type WorkerHandlerContract = Omit<ExportedHandler<WorkerBindings>, "fetch"> & {
  fetch(request: Request, env: WorkerBindings, ctx: ExecutionContext): Promise<Response>;
};

const workerHandler = {
  async fetch(request: Request, _env: WorkerBindings, ctx: ExecutionContext): Promise<Response> {
    return inReportedScope("fetch", async () => {
      const app = await loadApp();
      return app.fetch(request, undefined, ctx);
    });
  },

  async scheduled(controller: ScheduledController): Promise<void> {
    await inReportedScope("scheduled", async () => {
      const runCron = await loadCron();
      await runCron(controller.cron);
    });
  },

  async queue(batch: MessageBatch): Promise<void> {
    await inReportedScope("queue", async () => {
      const consumeEngineBatch = await loadConsumer();
      await consumeEngineBatch(batch);
    });
  },
} satisfies WorkerHandlerContract;

export default workerHandler;

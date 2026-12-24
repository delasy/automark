import type { EngineMessageOf, EngineMessageType } from "./messages.js";

export type JobHandler<T extends EngineMessageType> = (
  message: EngineMessageOf<T>,
) => Promise<void>;

export type JobHandlers = { readonly [T in EngineMessageType]?: () => Promise<JobHandler<T>> };

export const jobHandlers: JobHandlers = {
  "query.poll": async () => (await import("./jobs/run-query.job.js")).pollQueryJob,
  "query.collect": async () => (await import("./jobs/run-query.job.js")).collectQueryJob,
  "lead.draft": async () => (await import("./jobs/draft-lead.job.js")).draftLeadJob,
};

import type { EngineMessageOf, EngineMessageType } from "./messages.js";

export type UnfinishedJob = "no_message" | "waiting";

export type JobHandler<T extends EngineMessageType> = (
  message: EngineMessageOf<T>,
) => Promise<UnfinishedJob | undefined> | Promise<void>;

export type JobHandlers = { readonly [T in EngineMessageType]?: () => Promise<JobHandler<T>> };

export const jobHandlers: JobHandlers = {
  "profile.build": async () => (await import("./jobs/build-profile.job.js")).buildProfileJob,
  "customer.write": async () => (await import("./jobs/write-customer.job.js")).writeCustomerJob,
  "searches.extend": async () => (await import("./jobs/extend-searches.job.js")).extendSearchesJob,
  "searches.replan": async () => (await import("./jobs/replan-searches.job.js")).replanSearchesJob,
  "events.plan": async () => (await import("./jobs/plan-events.job.js")).planEventsJob,
  "accounts.sync": async () => (await import("./jobs/sync-accounts.job.js")).syncAccountsJob,
  "targeting.apply": async () => (await import("./jobs/apply-targeting.job.js")).applyTargetingJob,
  "query.poll": async () => (await import("./jobs/run-query.job.js")).pollQueryJob,
  "query.collect": async () => (await import("./jobs/run-query.job.js")).collectQueryJob,
  "signals.grade": async () => (await import("./jobs/grade-signals.job.js")).gradeSignalsJob,
  "lead.enrich": async () => (await import("./jobs/enrich-lead.job.js")).enrichLeadJob,
  "lead.draft": async () => (await import("./jobs/draft-lead.job.js")).draftLeadJob,
  "rejection.changed": async () =>
    (await import("./jobs/rejection-changed.job.js")).rejectionChangedJob,
  "digest.send": async () => (await import("./jobs/send-digest.job.js")).sendDigestJob,
};

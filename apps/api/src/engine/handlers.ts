import type { EngineMessageOf, EngineMessageType } from "./messages.js";

export type JobHandler<T extends EngineMessageType> = (
  message: EngineMessageOf<T>,
) => Promise<void>;

export type JobHandlers = { readonly [T in EngineMessageType]?: () => Promise<JobHandler<T>> };

export const jobHandlers: JobHandlers = {};

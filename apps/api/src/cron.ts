import { deleteOldSignals, finishRemovals } from "./engine/cleanup.js";
import { enqueueDigests } from "./engine/digest.js";
import { checkMonitors, dispatchDueQueries } from "./engine/dispatcher.js";
import { sendLeadsWithoutMessage } from "./engine/leads-without-message.js";
import { planMissingEvents } from "./engine/missing-events.js";
import { finishPaidOnboardings } from "./engine/preview/resume-paid-work.js";
import {
  replaceDeadSearches,
  replaceRejectedSearches,
  restartClocks,
} from "./engine/replace-searches.js";
import { releaseOverdueGrades } from "./engine/signals.js";
import { reportError, withErrorScope } from "./lib/error-reporting.js";
import { deleteUnusedOauthClients } from "./lib/oauth-client-cleanup.js";
import { deletedOrganizationService, organizationPlanBillingService } from "./services/index.js";

export const cronExpressions = {
  everyFiveMinutes: "*/5 * * * *",
  everyMorning: "0 7 * * *",
} as const;

interface CronJob {
  name: string;
  run: () => Promise<unknown>;
}

const cronJobs: Record<string, CronJob[]> = {
  [cronExpressions.everyFiveMinutes]: [
    {
      name: "organization-plan-pending-change",
      run: () => organizationPlanBillingService.applyDuePendingChanges(),
    },
    {
      name: "engine-dispatch",
      run: () => dispatchDueQueries(),
    },
    {
      name: "engine-replace-queries",
      run: async () => {
        await replaceDeadSearches();
        await replaceRejectedSearches();
      },
    },
    {
      name: "engine-paid-onboardings",
      run: () => finishPaidOnboardings(),
    },
    {
      name: "engine-leads-without-message",
      run: () => sendLeadsWithoutMessage(),
    },
  ],
  [cronExpressions.everyMorning]: [
    {
      name: "organization-finish-deletions",
      run: () => deletedOrganizationService.finishAll(),
    },
    {
      name: "engine-cleanup",
      run: () => deleteOldSignals(),
    },
    {
      name: "engine-finish-removals",
      run: () => finishRemovals(),
    },
    {
      name: "engine-restart-clocks",
      run: () => restartClocks(),
    },
    {
      name: "engine-release-grades",
      run: () => releaseOverdueGrades(),
    },
    {
      name: "engine-plan-missing-events",
      run: () => planMissingEvents(),
    },
    {
      name: "engine-check-monitors",
      run: () => checkMonitors(),
    },
    {
      name: "engine-digest",
      run: () => enqueueDigests(),
    },
    {
      name: "oauth-client-cleanup",
      run: () => deleteUnusedOauthClients(),
    },
  ],
};

export async function runCron(cron: string): Promise<void> {
  const jobs = cronJobs[cron];

  if (jobs === undefined) {
    const error = new Error(`No cron jobs registered for "${cron}"`);
    reportError(error, { extra: { cron } });
    throw error;
  }

  const results = await Promise.allSettled(
    jobs.map((job) =>
      withErrorScope(async (scope) => {
        scope.setUser(null);

        try {
          await job.run();
        } catch (err) {
          reportError(err, { extra: { cron, job: job.name } });
          throw err;
        }
      }),
    ),
  );

  const failures = results.flatMap((result) =>
    result.status === "rejected" ? [result.reason] : [],
  );

  if (failures.length > 0) {
    throw new AggregateError(failures, `${failures.length} cron job(s) failed for "${cron}"`);
  }
}

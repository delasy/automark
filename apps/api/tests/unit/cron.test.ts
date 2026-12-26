import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import { resetCloudflareFakes } from "../helpers/cloudflare-workers.js";

const {
  mockCaptureException,
  mockCheckMonitors,
  mockDeletedOrganizationService,
  mockDeleteOldSignals,
  mockDeleteUnusedOauthClients,
  mockDispatchDueQueries,
  mockEnqueueDigests,
  mockFinishPaidOnboardings,
  mockFinishRemovals,
  mockPlanMissingEvents,
  mockReleaseOverdueGrades,
  mockReplaceDeadSearches,
  mockReplaceRejectedSearches,
  mockRestartClocks,
  mockSendLeadsWithoutMessage,
  mockOrganizationPlanBillingService,
} = vi.hoisted(() => ({
  mockCaptureException: vi.fn(),
  mockCheckMonitors: vi.fn(async () => undefined),
  mockDeletedOrganizationService: { finishAll: vi.fn(async () => undefined) },
  mockDeleteOldSignals: vi.fn(async () => undefined),
  mockDeleteUnusedOauthClients: vi.fn(async () => undefined),
  mockDispatchDueQueries: vi.fn(async () => undefined),
  mockEnqueueDigests: vi.fn(async () => undefined),
  mockFinishPaidOnboardings: vi.fn(async () => undefined),
  mockFinishRemovals: vi.fn(async () => undefined),
  mockPlanMissingEvents: vi.fn(async () => undefined),
  mockReleaseOverdueGrades: vi.fn(async () => undefined),
  mockReplaceDeadSearches: vi.fn(async () => undefined),
  mockReplaceRejectedSearches: vi.fn(async () => undefined),
  mockRestartClocks: vi.fn(async () => undefined),
  mockSendLeadsWithoutMessage: vi.fn(async () => undefined),
  mockOrganizationPlanBillingService: { applyDuePendingChanges: vi.fn(async () => undefined) },
}));

vi.mock("../../src/engine/cleanup.js", () => ({
  deleteOldSignals: mockDeleteOldSignals,
  finishRemovals: mockFinishRemovals,
}));
vi.mock("../../src/engine/digest.js", () => ({ enqueueDigests: mockEnqueueDigests }));
vi.mock("../../src/engine/dispatcher.js", () => ({
  checkMonitors: mockCheckMonitors,
  dispatchDueQueries: mockDispatchDueQueries,
}));
vi.mock("../../src/engine/leads-without-message.js", () => ({
  sendLeadsWithoutMessage: mockSendLeadsWithoutMessage,
}));
vi.mock("../../src/engine/missing-events.js", () => ({
  planMissingEvents: mockPlanMissingEvents,
}));
vi.mock("../../src/engine/preview/resume-paid-work.js", () => ({
  finishPaidOnboardings: mockFinishPaidOnboardings,
}));
vi.mock("../../src/engine/replace-searches.js", () => ({
  replaceDeadSearches: mockReplaceDeadSearches,
  replaceRejectedSearches: mockReplaceRejectedSearches,
  restartClocks: mockRestartClocks,
}));
vi.mock("../../src/engine/signals.js", () => ({ releaseOverdueGrades: mockReleaseOverdueGrades }));

vi.mock("../../src/lib/oauth-client-cleanup.js", () => ({
  deleteUnusedOauthClients: mockDeleteUnusedOauthClients,
}));

vi.mock("../../src/lib/error-reporting.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/error-reporting.js")>()),
  reportError: mockCaptureException,
}));

vi.mock("../../src/services/index.js", () => ({
  deletedOrganizationService: mockDeletedOrganizationService,
  organizationPlanBillingService: mockOrganizationPlanBillingService,
}));

const { cronExpressions, runCron } = await import("../../src/cron.js");

beforeEach(() => {
  resetCloudflareFakes();
  vi.clearAllMocks();
});

const WranglerTriggersSchema = z.object({
  triggers: z.object({ crons: z.array(z.string()) }),
});

function wranglerCrons(): string[] {
  const configPath = fileURLToPath(new URL("../../wrangler.jsonc", import.meta.url));
  const parsed = ts.parseConfigFileTextToJson(configPath, readFileSync(configPath, "utf8"));

  return WranglerTriggersSchema.parse(parsed.config).triggers.crons;
}

describe("runCron", () => {
  it("has jobs for exactly the cron triggers wrangler.jsonc schedules", () => {
    expect(wranglerCrons().toSorted()).toEqual(Object.values(cronExpressions).toSorted());
  });

  it("applies due plan changes, dispatches and replaces searches, finishes paid onboardings and sends leads without a message again every five minutes", async () => {
    await expect(runCron(cronExpressions.everyFiveMinutes)).resolves.toBeUndefined();

    expect(mockOrganizationPlanBillingService.applyDuePendingChanges).toHaveBeenCalledTimes(1);
    expect(mockDispatchDueQueries).toHaveBeenCalledExactlyOnceWith();
    expect(mockReplaceDeadSearches).toHaveBeenCalledExactlyOnceWith();
    expect(mockReplaceRejectedSearches).toHaveBeenCalledExactlyOnceWith();
    expect(mockFinishPaidOnboardings).toHaveBeenCalledExactlyOnceWith();
    expect(mockSendLeadsWithoutMessage).toHaveBeenCalledExactlyOnceWith();
    expect(mockDeleteOldSignals).not.toHaveBeenCalled();
    expect(mockCheckMonitors).not.toHaveBeenCalled();
  });

  it("runs every other daily job at 07:00 UTC even when the cleanup fails, and reports it", async () => {
    const err = new Error("cleanup failed");
    mockDeleteOldSignals.mockRejectedValueOnce(err);

    await expect(runCron("0 7 * * *")).rejects.toThrow(AggregateError);

    expect(mockCaptureException).toHaveBeenCalledExactlyOnceWith(err, {
      extra: { cron: "0 7 * * *", job: "engine-cleanup" },
    });
    expect(mockFinishRemovals).toHaveBeenCalledExactlyOnceWith();
    expect(mockRestartClocks).toHaveBeenCalledExactlyOnceWith();
    expect(mockReleaseOverdueGrades).toHaveBeenCalledExactlyOnceWith();
    expect(mockPlanMissingEvents).toHaveBeenCalledExactlyOnceWith();
    expect(mockCheckMonitors).toHaveBeenCalledExactlyOnceWith();
    expect(mockEnqueueDigests).toHaveBeenCalledExactlyOnceWith();
    expect(mockDeleteUnusedOauthClients).toHaveBeenCalledExactlyOnceWith();
    expect(mockDeletedOrganizationService.finishAll).toHaveBeenCalledExactlyOnceWith();
    expect(mockDispatchDueQueries).not.toHaveBeenCalled();
  });

  it("reports a failed job, runs the others and rejects with every failure", async () => {
    const err = new Error("pending change failed");
    mockOrganizationPlanBillingService.applyDuePendingChanges.mockRejectedValueOnce(err);

    await expect(runCron(cronExpressions.everyFiveMinutes)).rejects.toThrow(AggregateError);

    expect(mockCaptureException).toHaveBeenCalledWith(err, {
      extra: { cron: cronExpressions.everyFiveMinutes, job: "organization-plan-pending-change" },
    });
    expect(mockDispatchDueQueries).toHaveBeenCalledTimes(1);
  });

  it("reports a trigger that no job is registered for", async () => {
    await expect(runCron("13 4 * * *")).rejects.toThrow('No cron jobs registered for "13 4 * * *"');

    expect(mockCaptureException).toHaveBeenCalledWith(expect.any(Error), {
      extra: { cron: "13 4 * * *" },
    });
    expect(mockOrganizationPlanBillingService.applyDuePendingChanges).not.toHaveBeenCalled();
  });
});

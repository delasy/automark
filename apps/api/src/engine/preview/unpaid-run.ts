import { repositories, type UnpaidRunKind, type UsageProvider } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { AsyncLocalStorage } from "node:async_hooks";
import { claimOnce } from "../../lib/claims.js";
import { reportError, reportMessage } from "../../lib/error-reporting.js";
import { budgetDayStart, previewConstants } from "./constants.js";

export interface UnpaidRun {
  kind: UnpaidRunKind;
  productId: string;
  queryId?: string;
  since: Date;
  unansweredSince?: Date;
}

export interface PricedCall {
  maxCostMicros?: number;
  operation: string;
  provider: UsageProvider;
}

type BudgetRefusal = "busy" | "ended" | "over_limit" | "unknown_cost";

export class BudgetRefusedError extends Error {
  public override readonly name = "BudgetRefusedError";

  public constructor(
    public readonly run: UnpaidRun,
    public readonly reason: BudgetRefusal,
    { operation, provider }: PricedCall,
  ) {
    super(`${provider} ${operation} was refused for an unpaid ${run.kind}: ${reason}`);
  }
}

const runs = new AsyncLocalStorage<UnpaidRun>();

export async function inUnpaidRun<T>(run: UnpaidRun, work: () => Promise<T>): Promise<T> {
  return runs.run(run, work);
}

export function currentUnpaidRun(): UnpaidRun | undefined {
  return runs.getStore();
}

async function refusalOf(run: UnpaidRun, now: Date): Promise<BudgetRefusal> {
  const { reservedMicros } = await repositories.providerUsage.costOfUnpaidRun(run);

  if (reservedMicros > 0) {
    return "busy";
  }

  const { kind, productId } = run;
  const isOpen = await repositories.providerUsage.isUnpaidRunOpen({ kind, now, productId });
  return isOpen ? "over_limit" : "ended";
}

export async function reserveCost(call: PricedCall): Promise<string | undefined> {
  const run = currentUnpaidRun();

  if (run === undefined) {
    return undefined;
  }

  const { maxCostMicros, operation, provider } = call;

  if (maxCostMicros === undefined) {
    throw new BudgetRefusedError(run, "unknown_cost", call);
  }

  const { dayBudgetMicros, runCapMicros, setupCapMicros } = previewConstants;
  const now = new Date();
  const reservation = await repositories.providerUsage.reserveCost({
    ...run,
    day: { capMicros: dayBudgetMicros, since: budgetDayStart(now) },
    maxCostMicros: Math.ceil(maxCostMicros),
    now,
    operation,
    provider,
    run: {
      capMicros: run.kind === "setup" ? setupCapMicros : runCapMicros,
      since: run.since,
      unansweredSince: run.unansweredSince,
    },
  });

  if (reservation === null) {
    throw new BudgetRefusedError(run, await refusalOf(run, now), call);
  }

  return reservation;
}

export async function reportBudgetRefusal(err: BudgetRefusedError): Promise<void> {
  const { kind, productId } = err.run;

  if (err.reason === "unknown_cost") {
    reportError(err, { extra: { phase: "engine_unknown_cost", productId } });
    return;
  }

  if (err.reason === "ended") {
    return;
  }

  if (await claimOnce(`engine:unpaid-limit:${kind}:${productId}`, time.ONE_DAY)) {
    reportMessage("An unpaid run was stopped by its spending limits", "warning", {
      extra: { ...(await repositories.providerUsage.costOfUnpaidRun(err.run)), kind, productId },
    });
  }
}

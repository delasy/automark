import { LeadStatus, type LeadWindow, repositories } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import { enqueueAll } from "./enqueue.js";

const DIGEST_TIME_MS = 7 * time.ONE_HOUR;

export interface DigestWindow extends LeadWindow {
  day: string;
}

export function digestWindow(now: Date): DigestWindow {
  const dayStart = Math.floor((now.getTime() - DIGEST_TIME_MS) / time.ONE_DAY) * time.ONE_DAY;
  const createdBefore = new Date(dayStart + DIGEST_TIME_MS);

  return {
    createdBefore,
    createdSince: new Date(createdBefore.getTime() - time.ONE_DAY),
    day: createdBefore.toISOString().slice(0, 10),
    statuses: [LeadStatus.new, LeadStatus.ready],
  };
}

export async function enqueueDigests(): Promise<void> {
  const organizationIds = await repositories.organization.listPayingIdsWithLeads(
    digestWindow(new Date()),
  );
  await enqueueAll(
    organizationIds.map((organizationId) => ({ type: "digest.send", organizationId })),
  );
}

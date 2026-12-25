import { settledValue } from "@huglead/async-utils";
import { time } from "@huglead/shared/constants";
import { DurableObjectRateLimitStore } from "../../lib/rate-limit-store.js";
import { reportFailure } from "../report-failure.js";
import { previewConstants } from "./constants.js";
import { networkKey, personKeys } from "./limit-keys.js";

export type DailyCount = keyof typeof previewConstants.dailyCounts;

interface CountedPerson {
  ipAddress: string;
  user: { email: string; id: string };
}

interface DailyLimit {
  count: number;
  key: string;
}

export interface CountedHit {
  isWithin: boolean;
  key: string;
  resetTime: Date;
}

const store = new DurableObjectRateLimitStore();
store.init({ windowMs: time.ONE_DAY });

function limitsOf(name: DailyCount, { ipAddress, user }: CountedPerson): DailyLimit[] {
  const { perIpAddress, perPerson } = previewConstants.dailyCounts[name];
  const person = personKeys(user);

  return [
    { count: perPerson, key: person.user },
    { count: perPerson, key: person.email },
    { count: perIpAddress, key: `network:${networkKey(ipAddress)}` },
  ].map(({ count, key }) => ({ count, key: `onboarding:${name}:${key}` }));
}

async function countHit({ count, key }: DailyLimit): Promise<CountedHit> {
  const { resetTime, totalHits } = await store.increment(key);
  return { isWithin: totalHits <= count, key, resetTime };
}

export async function giveBackHits(hits: readonly CountedHit[]): Promise<void> {
  await Promise.all(
    hits.map(async ({ key, resetTime }) =>
      reportFailure("daily_count_release", () => store.release(key, resetTime)),
    ),
  );
}

export async function countForToday(
  name: DailyCount,
  person: CountedPerson,
): Promise<CountedHit[] | null> {
  const limits = limitsOf(name, person);
  const results = await Promise.allSettled(limits.map(countHit));
  const hits = results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));

  if (hits.length === limits.length && hits.every(({ isWithin }) => isWithin)) {
    return hits;
  }

  await giveBackHits(hits);
  results.forEach((result) => settledValue(result));
  return null;
}

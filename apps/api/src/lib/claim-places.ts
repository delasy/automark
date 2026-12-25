import { randomUUID } from "node:crypto";
import { claimOnce, readClaim, releaseClaim } from "./claims.js";

export interface PlaceLimit {
  count: number;
  key: string;
  lifetimeMs: number;
}

interface PlaceHolder {
  id: string;
  reuseAfterMs?: number;
}

export interface ClaimedPlaces {
  keys: string[];
  value: string;
}

const SEPARATOR = "|";

function placeKeys({ count, key }: PlaceLimit): string[] {
  return Array.from({ length: count }, (_, place) => `${key}:${String(place + 1)}`);
}

async function holdsAlready(key: string, { id, reuseAfterMs }: PlaceHolder): Promise<boolean> {
  if (reuseAfterMs === undefined) {
    return false;
  }

  const [holderId, claimedAt] = (await readClaim(key))?.split(SEPARATOR) ?? [];
  return holderId === id && Number(claimedAt) <= Date.now() - reuseAfterMs;
}

async function claimPlace(
  limit: PlaceLimit,
  holder: PlaceHolder,
  { keys, value }: ClaimedPlaces,
): Promise<boolean> {
  const places = placeKeys(limit);

  for (const key of places) {
    if (await holdsAlready(key, holder)) {
      return true;
    }
  }

  for (const key of places) {
    keys.push(key);

    if (await claimOnce(key, limit.lifetimeMs, value)) {
      return true;
    }

    keys.pop();
  }

  return false;
}

export async function releasePlaces({ keys, value }: ClaimedPlaces): Promise<void> {
  await Promise.all(keys.map((key) => releaseClaim(key, value)));
}

export async function claimPlaces(
  limits: readonly PlaceLimit[],
  holder: PlaceHolder,
): Promise<ClaimedPlaces | null> {
  const value = [holder.id, Date.now(), randomUUID()].join(SEPARATOR);
  const claimed: ClaimedPlaces = { keys: [], value };

  try {
    for (const limit of limits) {
      if (!(await claimPlace(limit, holder, claimed))) {
        await releasePlaces(claimed);
        return null;
      }
    }
  } catch (err) {
    await releasePlaces(claimed);
    throw err;
  }

  return claimed;
}

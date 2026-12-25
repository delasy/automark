import {
  durableObjectAction,
  durableObjectPayload,
  durableObjectReply,
  durableObjectUnknownAction,
} from "@huglead/shared/utils";
import { DurableObject } from "cloudflare:workers";
import * as z from "zod";

const BUCKET_KEY = "bucket";
const WINDOW_PREFIX = "window:";

const STORAGE_KEYS_PER_CALL = 128;

const TokenBucketRequestSchema = z.object({
  capacity: z.number().positive(),
  refillPerMs: z.number().positive(),
  ttlMs: z.number().int().positive(),
});

const WindowRequestSchema = z.object({
  key: z.string().min(1),
  windowMs: z.number().int().positive(),
});

const WindowReleaseSchema = z.object({
  key: z.string().min(1),
  resetAt: z.number(),
});

interface BucketState {
  expiresAt: number;
  tokens: number;
  updatedAt: number;
}

interface WindowState {
  resetAt: number;
  totalHits: number;
}

interface StoredDeadline {
  at: number;
  storageKey: string;
}

export interface TokenBucketReply {
  allowed: boolean;
}

export interface WindowReply {
  resetAt: number;
  totalHits: number;
}

function windowStorageKey(key: string): string {
  return `${WINDOW_PREFIX}${key}`;
}

export class RateLimiterDO extends DurableObject {
  public async fetch(request: Request): Promise<Response> {
    const action = durableObjectAction(request);

    if (action === "token-bucket") {
      return durableObjectReply(
        await this.consumeToken(await durableObjectPayload(request, TokenBucketRequestSchema)),
      );
    }

    if (action === "window-increment") {
      return durableObjectReply(
        await this.incrementWindow(await durableObjectPayload(request, WindowRequestSchema)),
      );
    }

    if (action === "window-release") {
      await this.releaseWindow(await durableObjectPayload(request, WindowReleaseSchema));
      return durableObjectReply({});
    }

    if (action === "reset") {
      await this.ctx.storage.deleteAll();
      return durableObjectReply({});
    }

    return durableObjectUnknownAction(action);
  }

  public async alarm(): Promise<void> {
    const [bucket, windows] = await Promise.all([
      this.ctx.storage.get<BucketState>(BUCKET_KEY),
      this.ctx.storage.list<WindowState>({ prefix: WINDOW_PREFIX }),
    ]);

    const now = Date.now();
    const deadlines: StoredDeadline[] = [...windows].map(([storageKey, window]) => ({
      at: window.resetAt,
      storageKey,
    }));

    if (bucket !== undefined) {
      deadlines.push({ at: bucket.expiresAt, storageKey: BUCKET_KEY });
    }

    const live = deadlines.filter((deadline) => deadline.at > now);

    if (live.length === 0) {
      await this.ctx.storage.deleteAll();
      return;
    }

    const expired = deadlines
      .filter((deadline) => deadline.at <= now)
      .map((deadline) => deadline.storageKey);
    const deletes: Promise<number>[] = [];

    for (let start = 0; start < expired.length; start += STORAGE_KEYS_PER_CALL) {
      deletes.push(this.ctx.storage.delete(expired.slice(start, start + STORAGE_KEYS_PER_CALL)));
    }

    await Promise.all(deletes);
    await this.ctx.storage.setAlarm(Math.min(...live.map((deadline) => deadline.at)));
  }

  private async consumeToken(
    request: z.infer<typeof TokenBucketRequestSchema>,
  ): Promise<TokenBucketReply> {
    const now = Date.now();
    const stored = await this.ctx.storage.get<BucketState>(BUCKET_KEY);
    const live = stored !== undefined && stored.expiresAt > now;
    const elapsed = live ? Math.max(0, now - stored.updatedAt) : 0;
    const carried = live ? stored.tokens : request.capacity;
    const tokens = Math.min(request.capacity, carried + elapsed * request.refillPerMs);
    const allowed = tokens >= 1;
    const expiresAt = now + request.ttlMs;

    await Promise.all([
      this.ctx.storage.put<BucketState>(BUCKET_KEY, {
        expiresAt,
        tokens: allowed ? tokens - 1 : tokens,
        updatedAt: now,
      }),
      this.ctx.storage.setAlarm(expiresAt),
    ]);

    return { allowed };
  }

  private async incrementWindow(
    request: z.infer<typeof WindowRequestSchema>,
  ): Promise<WindowReply> {
    const now = Date.now();
    const storageKey = windowStorageKey(request.key);
    const stored = await this.ctx.storage.get<WindowState>(storageKey);
    const live = stored !== undefined && stored.resetAt > now;

    const next: WindowState = live
      ? { resetAt: stored.resetAt, totalHits: stored.totalHits + 1 }
      : { resetAt: now + request.windowMs, totalHits: 1 };

    await this.ctx.storage.put<WindowState>(storageKey, next);

    if (!live) {
      await this.armAlarmBy(next.resetAt);
    }

    return next;
  }

  private async releaseWindow({
    key,
    resetAt,
  }: z.infer<typeof WindowReleaseSchema>): Promise<void> {
    const storageKey = windowStorageKey(key);
    const stored = await this.ctx.storage.get<WindowState>(storageKey);

    if (stored !== undefined && stored.resetAt === resetAt && stored.totalHits > 0) {
      await this.ctx.storage.put<WindowState>(storageKey, {
        resetAt,
        totalHits: stored.totalHits - 1,
      });
    }
  }

  private async armAlarmBy(deadline: number): Promise<void> {
    const current = await this.ctx.storage.getAlarm();

    if (current === null || deadline < current) {
      await this.ctx.storage.setAlarm(deadline);
    }
  }
}

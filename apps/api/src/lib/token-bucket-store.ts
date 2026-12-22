import { callDurableObject, EmptyReplySchema } from "@automark/shared/utils";
import * as z from "zod";
import { bindings, durableObject } from "../bindings.js";
import { rateLimiter } from "../constants/rate-limiter.constant.js";
import { reportError } from "./error-reporting.js";

const TokenBucketReplySchema = z.object({ allowed: z.boolean() });

export type TokenBucketKeyBuilder = (id: string) => string;

export interface TokenBucketOptions {
  keyBuilder: TokenBucketKeyBuilder;
  ttlMs?: number;
  windowMs?: number;
  failClosed?: boolean;
}

export class TokenBucketStore {
  private readonly refillPerMs: number;
  private readonly ttlMs: number;
  private readonly keyBuilder: TokenBucketKeyBuilder;
  private readonly failClosed: boolean;

  public constructor(
    private readonly capacity: number,
    options: TokenBucketOptions,
  ) {
    const windowMs = options.windowMs ?? rateLimiter.WINDOW_MS;

    this.refillPerMs = capacity / windowMs;
    this.ttlMs = options.ttlMs ?? windowMs;
    this.keyBuilder = options.keyBuilder;
    this.failClosed = options.failClosed ?? false;
  }

  public async tryAcquire(id: string): Promise<boolean> {
    const key = this.keyBuilder(id);

    try {
      const reply = await callDurableObject(
        durableObject(bindings.RATE_LIMITER, key, "ratelimit"),
        "token-bucket",
        { capacity: this.capacity, refillPerMs: this.refillPerMs, ttlMs: this.ttlMs },
        TokenBucketReplySchema,
      );

      return reply.allowed;
    } catch (err) {
      reportError(err, { extra: { op: "token-bucket", key } });
      return !this.failClosed;
    }
  }

  public async evict(id: string): Promise<void> {
    const key = this.keyBuilder(id);

    try {
      await callDurableObject(
        durableObject(bindings.RATE_LIMITER, key, "ratelimit"),
        "reset",
        {},
        EmptyReplySchema,
      );
    } catch (err) {
      reportError(err, { extra: { op: "token-bucket-evict", key } });
    }
  }
}

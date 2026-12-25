import { storageKeys, time } from "@huglead/shared/constants";
import {
  callDurableObject,
  type DurableObjectFetchStub,
  EmptyReplySchema,
} from "@huglead/shared/utils";
import * as z from "zod";
import { bindings, durableObject } from "../bindings.js";

const WindowReplySchema = z.object({
  resetAt: z.number(),
  totalHits: z.number(),
});

export interface RateLimitInfo {
  resetTime?: Date;
  totalHits: number;
}

export class DurableObjectRateLimitStore {
  private windowMs: number = time.ONE_MINUTE;

  public init(options: { windowMs: number }): void {
    this.windowMs = options.windowMs;
  }

  public async increment(key: string): Promise<Required<RateLimitInfo>> {
    const reply = await callDurableObject(
      this.stub(key),
      "window-increment",
      { key, windowMs: this.windowMs },
      WindowReplySchema,
    );
    return { resetTime: new Date(reply.resetAt), totalHits: reply.totalHits };
  }

  public async release(key: string, resetTime: Date): Promise<void> {
    await callDurableObject(
      this.stub(key),
      "window-release",
      { key, resetAt: resetTime.getTime() },
      EmptyReplySchema,
    );
  }

  private stub(key: string): DurableObjectFetchStub {
    return durableObject(
      bindings.RATE_LIMITER,
      `${storageKeys.rateLimitPrefix}${key}`,
      "ratelimit",
    );
  }
}

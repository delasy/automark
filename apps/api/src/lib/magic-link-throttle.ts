import { storageKeys } from "@automark/shared/constants";
import { createHash } from "node:crypto";
import { magicLinkSend } from "../constants/rate-limiter.constant.js";
import { env } from "../env.js";
import { TokenBucketStore } from "./token-bucket-store.js";

function hashEmail(email: string): string {
  return createHash("sha256").update(email).digest("hex");
}

export class MagicLinkSendThrottle {
  private readonly store: TokenBucketStore;

  public constructor() {
    this.store = new TokenBucketStore(magicLinkSend.CAPACITY, {
      keyBuilder: (email) => storageKeys.magicLinkSend(hashEmail(email)),
      windowMs: magicLinkSend.WINDOW_MS,
      failClosed: true,
    });
  }

  public async tryAcquire(email: string): Promise<boolean> {
    if (env.E2E) {
      return true;
    }

    return this.store.tryAcquire(email);
  }
}

export const magicLinkSendThrottle = new MagicLinkSendThrottle();

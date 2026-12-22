import { storageKeys } from "@automark/shared/constants";
import { changeEmailSend } from "../constants/rate-limiter.constant.js";
import { env } from "../env.js";
import { type TokenBucketKeyBuilder, TokenBucketStore } from "./token-bucket-store.js";

export class ChangeEmailSendThrottle {
  private readonly store: TokenBucketStore;

  public constructor(keyBuilder: TokenBucketKeyBuilder) {
    this.store = new TokenBucketStore(changeEmailSend.CAPACITY, {
      keyBuilder,
      windowMs: changeEmailSend.WINDOW_MS,
      failClosed: true,
    });
  }

  public async tryAcquire(userId: string): Promise<boolean> {
    if (env.E2E) {
      return true;
    }

    return this.store.tryAcquire(userId);
  }
}

export const changeEmailConfirmationThrottle = new ChangeEmailSendThrottle(
  storageKeys.changeEmailSend,
);

export const changeEmailVerificationThrottle = new ChangeEmailSendThrottle(
  storageKeys.changeEmailVerificationSend,
);

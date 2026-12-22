export const storageKeys = {
  changeEmailSend: (userId: string) => `ce:send:${userId}`,
  changeEmailVerificationSend: (userId: string) => `ce:verify:${userId}`,
  magicLinkSend: (emailHash: string) => `ml:send:${emailHash}`,
  paddleOrphanCancel: (paddleSubscriptionId: string) =>
    `paddle:orphan-cancel:${paddleSubscriptionId}`,
  paddleOrphanRefund: (paddleTransactionId: string) =>
    `paddle:orphan-refund:${paddleTransactionId}`,
  paddleTrialEnd: (paddleSubscriptionId: string) => `paddle:trial-end:${paddleSubscriptionId}`,
  posthogSubscriptionEvent: (event: string, paddleSubscriptionId: string) =>
    `posthog:${event}:${paddleSubscriptionId}`,
  rateLimitKeyDelimiter: "\u001f",
  rateLimitPrefix: "rl:",
} as const;

export type StorageKeys = typeof storageKeys;

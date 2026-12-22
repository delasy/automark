import { time } from "@automark/shared/constants";

export const rateLimiter = {
  WINDOW_MS: time.ONE_MINUTE,
  UNKNOWN_CLIENT_IP: "unknown",
} as const;

export const changeEmailSend = {
  CAPACITY: 3,
  WINDOW_MS: time.FIFTEEN_MINUTES,
} as const;

export const magicLinkSend = {
  CAPACITY: 3,
  WINDOW_MS: time.FIFTEEN_MINUTES,
} as const;

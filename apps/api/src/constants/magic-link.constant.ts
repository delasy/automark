import { time } from "@automark/shared/constants";

export const magicLink = {
  SEND_PATH: "/api/auth/sign-in/magic-link",
  EXPIRES_IN_SECONDS: (5 * time.ONE_MINUTE) / time.ONE_SECOND,
} as const;

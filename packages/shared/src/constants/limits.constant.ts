export const limits = {
  MAX_TEAMS_PER_USER: 20,
} as const;

export type LimitKey = keyof typeof limits;

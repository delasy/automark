export const limits = {
  MAX_PRODUCTS_PER_TEAM: 10,
  MAX_TEAMS_PER_USER: 20,
} as const;

export type LimitKey = keyof typeof limits;

export const limits = {
  MAX_ORGANIZATIONS_PER_USER: 20,
} as const;

export type LimitKey = keyof typeof limits;

export const limits = {
  MAX_ORGANIZATIONS_PER_USER: 20,
  MAX_UNPAID_ORGANIZATIONS_PER_USER: 2,
} as const;

export type LimitKey = keyof typeof limits;

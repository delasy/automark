import { CROSS_ACCOUNT_TEST_USER, ONBOARDING_TEST_USER, TEST_USERS } from "@automark/db/constants";
import { planPrices } from "./plan.constant.js";

export const e2e = {
  AUTH_STORAGE_STATE_DIR: "./playwright/.auth",
  BASE_TEAM_SLUG_PREFIX: "e2e-base",
  CROSS_ACCOUNT_TEST_USER,
  ONBOARDING_TEST_USER,
  PLAN_PRICES: planPrices,
  TEAM_FIXTURE_ACCESS_HEADER: "x-automark-e2e-team-access",
  TEAM_FIXTURE_ACCESS_VALUE: "subscribed-team",
  TEST_USERS,
} as const;

export type E2EKey = keyof typeof e2e;
export type E2ETestUser = (typeof e2e.TEST_USERS)[number];

export function authStorageStatePath(index: number): string {
  return `${e2e.AUTH_STORAGE_STATE_DIR}/user-${index + 1}.json`;
}

export function e2eBaseTeamSlug(index: number): string {
  return `${e2e.BASE_TEAM_SLUG_PREFIX}-${index + 1}`;
}

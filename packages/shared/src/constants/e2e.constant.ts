import { CROSS_ACCOUNT_TEST_USER, ONBOARDING_TEST_USER, TEST_USERS } from "@huglead/db/constants";

export const e2e = {
  AUTH_STORAGE_STATE_DIR: "./playwright/.auth",
  BASE_ORGANIZATION_SLUG_PREFIX: "e2e-base",
  CROSS_ACCOUNT_TEST_USER,
  ONBOARDING_TEST_USER,
  ORGANIZATION_FIXTURE_ACCESS_HEADER: "x-huglead-e2e-organization-access",
  ORGANIZATION_FIXTURE_ACCESS_VALUE: "subscribed-organization",
  TEST_USERS,
} as const;

export type E2EKey = keyof typeof e2e;
export type E2ETestUser = (typeof e2e.TEST_USERS)[number];

export function authStorageStatePath(index: number): string {
  return `${e2e.AUTH_STORAGE_STATE_DIR}/user-${index + 1}.json`;
}

export function e2eBaseOrganizationSlug(index: number): string {
  return `${e2e.BASE_ORGANIZATION_SLUG_PREFIX}-${index + 1}`;
}

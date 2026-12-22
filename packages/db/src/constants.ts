export const TEST_USERS = [
  { email: "e2e-user-1@example.com", password: "PASSword1234!", name: "E2E User 1" },
  { email: "e2e-user-2@example.com", password: "PASSword1234!", name: "E2E User 2" },
  { email: "e2e-user-3@example.com", password: "PASSword1234!", name: "E2E User 3" },
  { email: "e2e-user-4@example.com", password: "PASSword1234!", name: "E2E User 4" },
  { email: "e2e-user-5@example.com", password: "PASSword1234!", name: "E2E User 5" },
  { email: "e2e-user-6@example.com", password: "PASSword1234!", name: "E2E User 6" },
  { email: "e2e-user-7@example.com", password: "PASSword1234!", name: "E2E User 7" },
  { email: "e2e-user-8@example.com", password: "PASSword1234!", name: "E2E User 8" },
  { email: "e2e-user-9@example.com", password: "PASSword1234!", name: "E2E User 9" },
  { email: "e2e-user-10@example.com", password: "PASSword1234!", name: "E2E User 10" },
  { email: "e2e-user-11@example.com", password: "PASSword1234!", name: "E2E User 11" },
  { email: "e2e-user-12@example.com", password: "PASSword1234!", name: "E2E User 12" },
  { email: "e2e-user-13@example.com", password: "PASSword1234!", name: "E2E User 13" },
  { email: "e2e-user-14@example.com", password: "PASSword1234!", name: "E2E User 14" },
  { email: "e2e-user-15@example.com", password: "PASSword1234!", name: "E2E User 15" },
  { email: "e2e-user-16@example.com", password: "PASSword1234!", name: "E2E User 16" },
] as const;

export type TestUser = (typeof TEST_USERS)[number];

export const ONBOARDING_TEST_USER = {
  email: "e2e-onboarding@example.com",
  password: "PASSword1234!",
  name: "E2E Onboarding User",
} as const;

export const CROSS_ACCOUNT_TEST_USER = {
  password: "PASSword1234!",
  name: "E2E Cross Account User",
} as const;

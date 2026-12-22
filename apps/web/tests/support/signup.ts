import type { Page } from "@playwright/test";
import { expect } from "../fixtures";

const SIGNUP_PASSWORD = "super-secret-12345";

export const EMAIL_FIELD_NAME = /^work email\b/u;
export const NAME_FIELD_NAME = /^full name\b/u;
export const TERMS_CHECKBOX_NAME = /^I agree to the Terms of Service and Privacy Policy\.?$/u;

export function uniqueEmail(parallelIndex: number): string {
  const suffix = Math.random().toString(36).slice(2, 8);
  return `e2e-signup-${Date.now()}-${parallelIndex}-${suffix}@example.com`;
}

export async function enterEmailStep(page: Page, email: string): Promise<void> {
  await page.getByRole("button", { name: "sign up with email", exact: true }).click();

  const emailField = page.getByRole("textbox", { name: EMAIL_FIELD_NAME });
  await expect(emailField, "the email step should start empty").toHaveValue("");
  await emailField.fill(email);
  await page.getByRole("button", { name: "continue", exact: true }).click();
}

export async function enterProfileStep(page: Page, name: string): Promise<void> {
  await expect(page.getByRole("heading", { name: "set up your profile" })).toBeVisible();
  await page.getByRole("textbox", { name: NAME_FIELD_NAME }).fill(name);
  await page.getByLabel("password", { exact: true }).fill(SIGNUP_PASSWORD);
  await page.getByRole("button", { name: "continue", exact: true }).click();
}

export async function acceptAndCreate(page: Page): Promise<void> {
  await expect(page.getByRole("heading", { name: "review & accept" })).toBeVisible();
  await page.getByRole("checkbox", { name: TERMS_CHECKBOX_NAME }).check();
  await page.getByRole("button", { name: "create account", exact: true }).click();
}

import { routes } from "@huglead/shared/constants";
import type { LeadPreviewStartDto } from "@huglead/shared/dtos";
import type { Locator, Page } from "@playwright/test";
import { expect } from "../fixtures";
import { CORS_HEADERS } from "./cors";

export const TYPED_COMPANY = {
  description: "We draw logos for cafes that open this year.",
  feature: "Logos in a week",
  industry: "Design",
  name: "Fern & Co",
} as const;

export function websiteHeading(page: Page): Locator {
  return page.getByRole("heading", { name: "Start with your website", exact: true });
}

export function goalsHeading(page: Page): Locator {
  return page.getByRole("heading", { name: "Goals", exact: true });
}

export function titlesHeading(page: Page): Locator {
  return page.getByRole("heading", { name: "Who buys from you?", exact: true });
}

export function companiesHeading(page: Page): Locator {
  return page.getByRole("heading", { name: "Which companies fit?", exact: true });
}

export function competitorsHeading(page: Page): Locator {
  return page.getByRole("heading", { name: "Who are your competitors?", exact: true });
}

export function reviewHeading(page: Page): Locator {
  return page.getByRole("heading", { name: "Check who we'll look for", exact: true });
}

export async function continueOnboarding(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Continue", exact: true }).click();
}

export async function startWithoutWebsite(page: Page): Promise<void> {
  await page.getByRole("button", { name: "I don't have a website", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Describe your company", exact: true }),
  ).toBeVisible();
}

export async function describeCompany(page: Page): Promise<void> {
  const nameField = page.getByLabel("Company name", { exact: true });
  await expect(nameField).toHaveValue("");
  await nameField.fill(TYPED_COMPANY.name);
  await page.getByLabel("Industry", { exact: true }).click();
  await page.getByRole("option", { name: TYPED_COMPANY.industry, exact: true }).click();
  await page.getByLabel("Description and value proposition").fill(TYPED_COMPANY.description);
  await page.getByLabel("Add key feature", { exact: true }).fill(TYPED_COMPANY.feature);
  await continueOnboarding(page);
}

export async function chooseGoals(page: Page): Promise<void> {
  await expect(goalsHeading(page)).toBeVisible();
  await page.getByRole("radio", { name: "Book calls or demos", exact: true }).click();
  await page.getByRole("radio", { name: "Direct", exact: true }).click();
  await continueOnboarding(page);
}

export async function openTitlesYourself(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Fill it in yourself", exact: true }).click();
  await expect(titlesHeading(page)).toBeVisible();
}

export async function answerPreviewStart(
  page: Page,
  start: () => Promise<LeadPreviewStartDto | null>,
): Promise<void> {
  await page.route("**/api/organizations/*/preview", async (route) => {
    if (route.request().method() === "POST") {
      const data = await start();
      await (data === null
        ? route.abort()
        : route.fulfill({ headers: CORS_HEADERS, json: { data, success: true } }));
    } else {
      await route.fallback();
    }
  });
}

export async function refusePreview(page: Page): Promise<void> {
  await answerPreviewStart(page, () =>
    Promise.resolve({ reason: "limit_reached", status: "refused" }),
  );
}

export async function confirmReview(page: Page): Promise<void> {
  await expect(reviewHeading(page)).toBeVisible();
  await page.getByRole("button", { name: "Confirm and preview leads", exact: true }).click();
}

export async function continueFromTitles(page: Page): Promise<void> {
  const named = (name: string) => page.getByRole("heading", { name, exact: true });

  for (const heading of [
    titlesHeading(page),
    companiesHeading(page),
    named("Who should we skip?"),
    named("What should we watch for?"),
    named("What do your buyers talk about?"),
    competitorsHeading(page),
  ]) {
    await expect(heading).toBeVisible();
    await continueOnboarding(page);
  }

  await confirmReview(page);
}

export async function fillInCustomerYourself(page: Page): Promise<void> {
  await openTitlesYourself(page);
  await continueFromTitles(page);
}

export async function expectOnboardingStep(
  page: Page,
  organizationId: string,
  step: string,
): Promise<void> {
  await expect(page).toHaveURL(
    ({ pathname, searchParams }) =>
      pathname === routes.onboarding &&
      searchParams.get("organization") === organizationId &&
      searchParams.get("step") === step,
  );
}

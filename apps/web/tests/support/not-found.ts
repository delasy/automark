import { expect, type Page } from "@playwright/test";

const NOT_FOUND_HEADING = "Nothing lives at this URL";
const NOT_FOUND_TITLE = "Page not found · Automark";

export async function expectNotFoundPage(page: Page): Promise<void> {
  await expect(page).not.toHaveURL(/\/login$/);
  await expect(
    page.getByRole("heading", { level: 1, name: NOT_FOUND_HEADING, exact: true }),
  ).toBeVisible();
  await expect(page, "the not found page carries its own title").toHaveTitle(NOT_FOUND_TITLE);
}

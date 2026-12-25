import type { Page } from "@playwright/test";
import { expect } from "../fixtures";

const LEADS_PATH = /^\/[^/]+$/u;

export async function expectLeadsPage(page: Page): Promise<void> {
  await expect(page.getByRole("heading", { level: 1, name: "Leads", exact: true })).toBeVisible();
  await expect(page, "Leads should be the first page of the organization").toHaveURL((url) =>
    LEADS_PATH.test(url.pathname),
  );
}

import type { Locator, Page } from "@playwright/test";
import { expect } from "../fixtures";

export function tab(page: Page, name: string): Locator {
  return page.getByRole("tab", { exact: true, name });
}

export function tabPanel(page: Page, name: string): Locator {
  return page.getByRole("tabpanel", { exact: true, name });
}

export async function openTab(page: Page, name: string): Promise<void> {
  await tab(page, name).click();
  await expect(tabPanel(page, name), `the ${name} panel should open`).toBeVisible();
}

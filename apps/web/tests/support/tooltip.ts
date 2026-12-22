import type { Locator, Page } from "@playwright/test";
import { expect } from "../fixtures";

export function tooltip(page: Page): Locator {
  return page.getByRole("tooltip");
}

export async function dismissTooltip(page: Page): Promise<void> {
  await page.mouse.move(0, 0);
  await expect(tooltip(page)).toHaveCount(0);
}

export async function expectHint(page: Page, trigger: Locator): Promise<void> {
  await trigger.hover();
  await expect(tooltip(page)).toBeVisible();
  await dismissTooltip(page);
}

export async function expectTooltip(page: Page, hint: string): Promise<void> {
  await expect(tooltip(page)).toHaveText(hint);
}

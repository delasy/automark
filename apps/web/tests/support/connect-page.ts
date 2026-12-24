import { routes } from "@huglead/shared/constants";
import type { Locator, Page } from "@playwright/test";
import { expect } from "../fixtures";

const IN_APP_CONNECT_PATH = /^\/[^/]+\/connect$/u;

export function connectHeading(page: Page): Locator {
  return page.getByRole("heading", { level: 1, name: "Connect your assistant", exact: true });
}

export function sidebarConnectLink(page: Page): Locator {
  return page
    .getByRole("navigation", { name: "Sidebar" })
    .getByRole("link", { name: "Connect", exact: true });
}

export async function openConnectFromSiteHeader(page: Page): Promise<void> {
  await page
    .getByRole("navigation", { name: "Primary" })
    .getByRole("link", { name: "Connect", exact: true })
    .click();
}

export async function expectInAppConnectPage(page: Page): Promise<void> {
  await expect(page, "Connect should open inside the app").toHaveURL((url) =>
    IN_APP_CONNECT_PATH.test(url.pathname),
  );
  await expect(connectHeading(page)).toBeVisible();
  await expect(sidebarConnectLink(page)).toHaveAttribute("aria-current", "page");
}

export async function expectPublicConnectPage(page: Page): Promise<void> {
  await expect(page, "Connect should stay public").toHaveURL(
    (url) => url.pathname === routes.connect,
  );
  await expect(connectHeading(page)).toBeVisible();
  await expect(sidebarConnectLink(page)).toHaveCount(0);
}

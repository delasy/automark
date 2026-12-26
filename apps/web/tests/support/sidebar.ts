import { routes } from "@huglead/shared/constants";
import type { Locator, Page } from "@playwright/test";
import { escapeRegExp } from "./regexp";

function sidebar(page: Page): Locator {
  return page.getByRole("complementary");
}

export function sidebarLinks(page: Page): Locator {
  return page.getByRole("navigation", { name: "Sidebar", exact: true }).getByRole("link");
}

export function settingsLinks(page: Page): Locator {
  return page.getByRole("navigation", { name: "Settings", exact: true }).getByRole("link");
}

export function organizationSettingsHeading(page: Page): Locator {
  return page.getByRole("heading", { level: 1, name: "Organization settings", exact: true });
}

function isPage(scope: Page | Locator): scope is Page {
  return "goto" in scope;
}

function displayNameCommaEmail(email: string): RegExp {
  return new RegExp(`, ${escapeRegExp(email)}$`, "u");
}

function userMenuButton(scope: Page | Locator, email: string): Locator {
  const accountArea = isPage(scope) ? sidebar(scope) : scope;

  return accountArea.getByRole("button", { name: displayNameCommaEmail(email) });
}

export function organizationSwitcherButton(
  scope: Page | Locator,
  organizationName: string,
): Locator {
  const area = isPage(scope) ? sidebar(scope) : scope;

  return area.getByRole("button", { name: organizationName, exact: true });
}

export function organizationSwitcherRow(scope: Page | Locator, organizationName: string): Locator {
  const page = isPage(scope) ? scope : scope.page();
  const area = isPage(scope) ? sidebar(scope) : scope;

  return area.getByRole("link").filter({ has: page.getByText(organizationName, { exact: true }) });
}

export function organizationSettingsGear(scope: Page | Locator, organizationName: string): Locator {
  const area = isPage(scope) ? sidebar(scope) : scope;

  return area.getByRole("link", { name: `${organizationName} settings`, exact: true });
}

export async function openAccountSettingsFromMenu(
  scope: Page | Locator,
  email: string,
): Promise<void> {
  const page = isPage(scope) ? scope : scope.page();
  const area = isPage(scope) ? sidebar(scope) : scope;

  await userMenuButton(area, email).click();
  await area
    .getByRole("link", { name: "Settings", exact: true })
    .and(page.locator(`[href="${routes.account}"]`))
    .click();
}

import type { Locator, Page } from "@playwright/test";
import { escapeRegExp } from "./regexp";

function sidebar(page: Page): Locator {
  return page.getByRole("complementary");
}

export function accountSettingsNav(scope: Page | Locator): Locator {
  return scope.getByRole("navigation", { name: "Account settings", exact: true });
}

export function generalHeading(page: Page): Locator {
  return page.getByRole("heading", { level: 1, name: "General", exact: true });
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

export function teamSwitcherButton(scope: Page | Locator, teamName: string): Locator {
  const area = isPage(scope) ? sidebar(scope) : scope;

  return area.getByRole("button", { name: teamName, exact: true });
}

export function teamSwitcherRow(scope: Page | Locator, teamName: string): Locator {
  const page = isPage(scope) ? scope : scope.page();
  const area = isPage(scope) ? sidebar(scope) : scope;

  return area.getByRole("link").filter({ has: page.getByText(teamName, { exact: true }) });
}

export async function openAccountSettingsFromMenu(
  scope: Page | Locator,
  email: string,
): Promise<void> {
  const area = isPage(scope) ? sidebar(scope) : scope;

  await userMenuButton(area, email).click();
  await area.getByRole("link", { name: "Settings", exact: true }).click();
}

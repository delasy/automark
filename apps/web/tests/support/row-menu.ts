import type { Locator, Page } from "@playwright/test";
import { expect } from "../fixtures";
import { dismissTooltip, expectTooltip } from "./tooltip";

type Scope = Locator | Page;

const ANY_ROW_ACTIONS = /^Actions for /u;
const LABELLED = /\S/u;

function pageOf(scope: Scope): Page {
  return "keyboard" in scope ? scope : scope.page();
}

export function rowActionsButton(scope: Scope, name: string | null = null): Locator {
  return name === null
    ? scope.getByRole("button", { name: ANY_ROW_ACTIONS })
    : scope.getByRole("button", { exact: true, name: `Actions for ${name}` });
}

function rowMenu(scope: Scope, name: string | null): Locator {
  return rowActionsButton(scope, name).locator("xpath=ancestor::div[1]");
}

export function rowMenuItem(scope: Scope, name: string | null, item: string): Locator {
  const menu = rowMenu(scope, name);

  return menu
    .getByRole("button", { exact: true, name: item })
    .or(menu.getByRole("link", { exact: true, name: item }));
}

function rowMenuItems(scope: Scope, name: string | null): Locator {
  const menu = rowMenu(scope, name);

  return menu.getByRole("button").or(menu.getByRole("link")).filter({ hasText: LABELLED });
}

export async function openRowMenu(scope: Scope, name: string | null = null): Promise<void> {
  const trigger = rowActionsButton(scope, name);
  await trigger.click();
  await expect(trigger, "the row menu should open").toHaveAttribute("aria-expanded", "true");
}

export async function closeRowMenu(scope: Scope, name: string | null = null): Promise<void> {
  await pageOf(scope).keyboard.press("Escape");
  await expect(rowActionsButton(scope, name)).toHaveAttribute("aria-expanded", "false");
  await expect(rowMenuItems(scope, name), "the closed menu should leave no items").toHaveCount(0);
}

export async function chooseRowMenuItem(
  scope: Scope,
  name: string | null,
  item: string,
): Promise<void> {
  await openRowMenu(scope, name);
  await rowMenuItem(scope, name, item).click();
}

export async function expectRowMenuItems(
  scope: Scope,
  name: string | null,
  items: readonly string[],
): Promise<void> {
  await openRowMenu(scope, name);
  await expect(
    rowMenuItems(scope, name),
    "the row menu should list exactly these items",
  ).toHaveText([...items]);
  await closeRowMenu(scope, name);
}

function statusLabel(scope: Scope, label: string): Locator {
  return scope.getByText(label, { exact: true });
}

export async function expectStatus(scope: Scope, label: string, message?: string): Promise<void> {
  await expect(statusLabel(scope, label), message).toHaveCount(1);
}

export async function expectStatusWithTooltip(scope: Scope, label: string): Promise<void> {
  const page = pageOf(scope);
  const text = statusLabel(scope, label);

  await expect(text, `the status should read ${label} to a screen reader`).toHaveCount(1);
  await text.locator("xpath=..").hover();
  await expectTooltip(page, label);
  await dismissTooltip(page);
}

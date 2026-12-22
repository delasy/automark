import type { Locator } from "@playwright/test";
import { expect } from "../fixtures";

export const AUTOSAVE_SAVED = "Saved";

export function autosaveStatus(scope: Locator): Locator {
  return scope.getByRole("status");
}

export async function expectAutosaved(scope: Locator): Promise<void> {
  await expect(autosaveStatus(scope), "the autosaved field should say Saved").toHaveText(
    AUTOSAVE_SAVED,
  );
}

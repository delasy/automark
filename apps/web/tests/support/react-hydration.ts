import type { Locator } from "@playwright/test";
import { expect } from "../fixtures";

export async function expectHydrated(element: Locator, what: string): Promise<void> {
  await expect
    .poll(
      () =>
        element.evaluate((node) =>
          Object.keys(node).some((key) => key.startsWith("__reactProps$")),
        ),
      { message: `React hydrates ${what}, so it answers clicks` },
    )
    .toBe(true);
}

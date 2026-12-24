import { routes } from "@huglead/shared/constants";
import { expect, test } from "./fixtures";

const RESET_GENERIC_ERROR = "Couldn't reset your password, try again.";
const UNKNOWN_TOKEN_PATH = `${routes.resetPassword}?token=invalid-or-expired-token`;

test.describe("Reset password page (guest)", () => {
  test.beforeEach(async ({ context }) => {
    await context.clearCookies();
  });

  test("a link without a token shows the expired-link state, which leads to a new request", async ({
    page,
  }) => {
    await test.step("open the reset page without a token", async () => {
      await page.goto(routes.resetPassword);
      await expect(page.getByRole("heading", { name: "Reset link expired" })).toBeVisible();
    });

    await test.step("ask for a new link", async () => {
      await page.getByRole("link", { name: "Request a new link", exact: true }).click();
      await expect(page, "request a new link should open forgot-password").toHaveURL(
        /\/forgot-password$/,
      );
      await expect(page.getByRole("heading", { name: "Reset your password" })).toBeVisible();
    });
  });

  test("shows a mismatch error when the two passwords differ", async ({ page }) => {
    await page.goto(UNKNOWN_TOKEN_PATH);

    await page.getByLabel("New password").fill("super-secret-12345");
    await page.getByLabel("Confirm password").fill("a-different-password-67890");
    await page.getByRole("button", { name: "Set new password", exact: true }).click();

    await expect(page.getByText("Passwords don't match")).toBeVisible();
    await expect(page.getByText(RESET_GENERIC_ERROR), "a mismatch should not be sent").toHaveCount(
      0,
    );
    await expect(page.getByRole("heading", { name: "Set a new password" })).toBeVisible();
  });

  test("an unknown token is refused with the generic error and the form stays open", async ({
    page,
  }) => {
    await page.goto(UNKNOWN_TOKEN_PATH);

    await page.getByLabel("New password").fill("super-secret-12345");
    await page.getByLabel("Confirm password").fill("super-secret-12345");
    await page.getByRole("button", { name: "Set new password", exact: true }).click();

    await expect(page.getByRole("alert").filter({ hasText: RESET_GENERIC_ERROR })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Password updated" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Set a new password" })).toBeVisible();
  });
});

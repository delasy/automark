import { routes } from "@automark/shared/constants";
import { expect, test } from "./fixtures";

const RESET_GENERIC_ERROR = "couldn't reset your password, try again.";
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
      await expect(page.getByRole("heading", { name: "reset link expired" })).toBeVisible();
    });

    await test.step("ask for a new link", async () => {
      await page.getByRole("link", { name: "request a new link", exact: true }).click();
      await expect(page, "request a new link should open forgot-password").toHaveURL(
        /\/forgot-password$/,
      );
      await expect(page.getByRole("heading", { name: "reset your password" })).toBeVisible();
    });
  });

  test("shows a mismatch error when the two passwords differ", async ({ page }) => {
    await page.goto(UNKNOWN_TOKEN_PATH);

    await page.getByLabel("new password").fill("super-secret-12345");
    await page.getByLabel("confirm password").fill("a-different-password-67890");
    await page.getByRole("button", { name: "set new password", exact: true }).click();

    await expect(page.getByText("passwords don't match")).toBeVisible();
    await expect(page.getByText(RESET_GENERIC_ERROR), "a mismatch should not be sent").toHaveCount(
      0,
    );
    await expect(page.getByRole("heading", { name: "set a new password" })).toBeVisible();
  });

  test("an unknown token is refused with the generic error and the form stays open", async ({
    page,
  }) => {
    await page.goto(UNKNOWN_TOKEN_PATH);

    await page.getByLabel("new password").fill("super-secret-12345");
    await page.getByLabel("confirm password").fill("super-secret-12345");
    await page.getByRole("button", { name: "set new password", exact: true }).click();

    await expect(page.getByRole("alert").filter({ hasText: RESET_GENERIC_ERROR })).toBeVisible();
    await expect(page.getByRole("heading", { name: "password updated" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "set a new password" })).toBeVisible();
  });
});

import { routes } from "@automark/shared/constants";
import { expect, test } from "./fixtures";

test.use({ storageState: { cookies: [], origins: [] } });

test.describe("landing page", () => {
  test("shows the hero with sign up and log in calls to action", async ({ page }) => {
    await page.goto(routes.home);

    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    const main = page.getByRole("main");
    await expect(main.getByRole("link", { name: "Sign up" })).toHaveAttribute(
      "href",
      routes.signup,
    );
    await expect(main.getByRole("link", { name: "Log in" })).toHaveAttribute("href", routes.login);
  });

  test("links the header to pricing, the changelog and the auth pages", async ({ page }) => {
    await page.goto(routes.home);

    const header = page.getByRole("navigation", { name: "Primary" });
    await expect(header.getByRole("link", { name: "Automark home" })).toHaveAttribute(
      "href",
      routes.home,
    );
    await expect(header.getByRole("link", { name: "Pricing" })).toHaveAttribute(
      "href",
      routes.pricing,
    );
    await expect(header.getByRole("link", { name: "Changelog" })).toHaveAttribute(
      "href",
      routes.changelog,
    );
    await expect(header.getByRole("link", { name: "Log in" })).toHaveAttribute(
      "href",
      routes.login,
    );
    await expect(header.getByRole("link", { name: "Sign up" })).toHaveAttribute(
      "href",
      routes.signup,
    );
  });

  test("links the footer to the legal pages and the changelog", async ({ page }) => {
    await page.goto(routes.home);

    const footer = page.getByRole("navigation", { name: "Footer" });
    await expect(footer.getByRole("link", { name: "Privacy" })).toHaveAttribute(
      "href",
      routes.privacy,
    );
    await expect(footer.getByRole("link", { name: "Terms" })).toHaveAttribute("href", routes.terms);
    await expect(footer.getByRole("link", { name: "Changelog" })).toHaveAttribute(
      "href",
      routes.changelog,
    );
    await expect(page.getByRole("contentinfo")).toContainText("Automark");
  });

  test("sends the hero sign up call to action to the signup page", async ({ page }) => {
    await page.goto(routes.home);

    await page.getByRole("main").getByRole("link", { name: "Sign up" }).click();

    await expect(page).toHaveURL(routes.signup);
  });
});

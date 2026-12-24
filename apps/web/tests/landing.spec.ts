import { routes } from "@huglead/shared/constants";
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
    await expect(main.getByText("Invite member", { exact: true })).toBeVisible();
    expect(
      await main.ariaSnapshot(),
      "a screen reader should find nothing of the drawn product preview",
    ).not.toContain("Invite member");
  });

  test("links the header to pricing, the changelog and the auth pages", async ({ page }) => {
    await page.goto(routes.home);

    const header = page.getByRole("navigation", { name: "Primary" });
    await expect(header.getByRole("link", { name: "Huglead home" })).toHaveAttribute(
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

  test("a phone gets the header links in a menu that Escape, a tap outside or a choice closes", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(routes.home);

    const header = page.getByRole("navigation", { name: "Primary" });
    const menuButton = header.getByRole("button", { name: "Open menu" });
    const pricing = header.getByRole("link", { name: "Pricing" });
    await expect(pricing).toHaveCount(0);

    await menuButton.click();
    await expect(pricing).toBeVisible();
    await expect(header.getByRole("link", { name: "Changelog" })).toBeVisible();
    await expect(header.getByRole("link", { name: "Log in" })).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(pricing).toHaveCount(0);

    await menuButton.click();
    await page.getByText("one shared workspace").click();
    await expect(pricing).toHaveCount(0);

    await menuButton.click();
    await pricing.click();
    await expect(page).toHaveURL(routes.pricing);
    await expect(menuButton).toHaveAttribute("aria-expanded", "false");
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
    await expect(page.getByRole("contentinfo")).toContainText("Huglead");
  });

  test("sends the hero sign up call to action to the signup page", async ({ page }) => {
    await page.goto(routes.home);

    await page.getByRole("main").getByRole("link", { name: "Sign up" }).click();

    await expect(page).toHaveURL(routes.signup);
  });
});

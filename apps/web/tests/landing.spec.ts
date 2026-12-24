import { emails, MCP_URL, routes } from "@huglead/shared/constants";
import { expect, test } from "./fixtures";
import { webOrigin } from "./ports";
import {
  expectInAppConnectPage,
  expectPublicConnectPage,
  openConnectFromSiteHeader,
  sidebarConnectLink,
} from "./support/connect-page";
import { expectHydrated } from "./support/react-hydration";
import { openTab, tab, tabPanel } from "./support/tabs";

const SIGNED_OUT = { cookies: [], origins: [] };

test.describe("landing page", () => {
  test.use({ storageState: SIGNED_OUT });

  test("leads from the page to sign up, connect and pricing", async ({ page }) => {
    await page.goto(routes.home);

    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    const main = page.getByRole("main");
    await expect(main.getByRole("link", { name: "Sign up" }).last()).toHaveAttribute(
      "href",
      routes.signup,
    );
    await expect(main.getByRole("link", { name: "See how to connect" })).toHaveAttribute(
      "href",
      routes.connect,
    );
    await expect(main.getByRole("link", { name: "See pricing" })).toHaveAttribute(
      "href",
      routes.pricing,
    );
  });

  test("links the header to pricing, connect, the changelog and the auth pages", async ({
    page,
  }) => {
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
    await expect(header.getByRole("link", { name: "Connect" })).toHaveAttribute(
      "href",
      routes.connect,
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
    await expect(header.getByRole("link", { name: "Connect" })).toBeVisible();
    await expect(header.getByRole("link", { name: "Changelog" })).toBeVisible();
    await expect(header.getByRole("link", { name: "Log in" })).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(pricing).toHaveCount(0);

    await menuButton.click();
    await page.getByRole("heading", { name: "How it works" }).click();
    await expect(pricing).toHaveCount(0);

    await menuButton.click();
    await pricing.click();
    await expect(page).toHaveURL(routes.pricing);
    await expect(menuButton).toHaveAttribute("aria-expanded", "false");
  });

  test("links the footer to the legal pages, pricing and the changelog", async ({ page }) => {
    await page.goto(routes.home);

    const footer = page.getByRole("navigation", { name: "Footer" });
    await expect(footer.getByRole("link", { name: "Privacy" })).toHaveAttribute(
      "href",
      routes.privacy,
    );
    await expect(footer.getByRole("link", { name: "Terms" })).toHaveAttribute("href", routes.terms);
    await expect(footer.getByRole("link", { name: "Refunds" })).toHaveAttribute(
      "href",
      routes.refunds,
    );
    await expect(footer.getByRole("link", { name: "Pricing" })).toHaveAttribute(
      "href",
      routes.pricing,
    );
    await expect(footer.getByRole("link", { name: "Changelog" })).toHaveAttribute(
      "href",
      routes.changelog,
    );
    await expect(page.getByRole("contentinfo")).toContainText("Huglead");
  });

  test("sends the hero sign up call to action to the signup page", async ({ page }) => {
    await page.goto(routes.home);

    await page.getByRole("main").getByRole("link", { name: "Sign up" }).first().click();

    await expect(page).toHaveURL(routes.signup);
  });

  test("opens the refund policy, with the address to write to, from pricing", async ({ page }) => {
    await page.goto(routes.pricing);

    await page
      .getByRole("main")
      .getByRole("link", { name: /refund/i })
      .click();

    await expect(page).toHaveURL(routes.refunds);
    await expect(
      page.getByRole("main").getByRole("link", { name: emails.support }),
    ).toHaveAttribute("href", `mailto:${emails.support}`);
  });
});

test.describe("connect page, signed out", () => {
  test.use({ storageState: SIGNED_OUT });

  test("opens from the header and copies the MCP URL from the step that asks for it", async ({
    context,
    page,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto(routes.home);

    await test.step("open Connect in the header", async () => {
      await openConnectFromSiteHeader(page);
      await expect(page).toHaveURL(routes.connect);
    });

    await test.step("copy the URL", async () => {
      const step = page.getByRole("listitem").filter({ hasText: "Paste this URL" });
      const copy = step.getByRole("button", { name: "Copy URL" });
      await expect(step.getByText(MCP_URL, { exact: true })).toBeVisible();
      await expectHydrated(copy, "the Copy URL button");
      await copy.click();

      await expect(step.getByRole("button", { name: "Copied" })).toBeVisible();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(MCP_URL);
    });
  });

  test("selects the MCP URL when the browser refuses the clipboard", async ({ context, page }) => {
    await context.grantPermissions([]);
    await page.goto(routes.connect);

    const copy = page.getByRole("button", { name: "Copy URL" });
    await expectHydrated(copy, "the Copy URL button");
    await copy.click();

    await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe(MCP_URL);
    await expect(page.getByRole("status").filter({ hasText: "copy it by hand" })).toBeVisible();
  });

  test("still opens for a browser whose session is no longer valid", async ({ context, page }) => {
    await context.addCookies([
      { name: "better-auth.session_token", url: webOrigin, value: "ended-session" },
    ]);
    await page.goto(routes.connect);

    await expectPublicConnectPage(page);
    await expect(tabPanel(page, "Claude")).toBeVisible();
  });

  test("shows one assistant's steps at a time, picked by click, keyboard or the URL hash", async ({
    page,
  }) => {
    await test.step("Claude comes first", async () => {
      await page.goto(routes.connect);
      await expect(tabPanel(page, "Claude")).toBeVisible();
      await expect(tabPanel(page, "ChatGPT")).toHaveCount(0);
      await expectHydrated(tab(page, "Claude"), "the Claude tab");
    });

    await test.step("click ChatGPT", async () => {
      await openTab(page, "ChatGPT");
      await expect(tabPanel(page, "Claude")).toHaveCount(0);
      await expect(page).toHaveURL(`${routes.connect}#chatgpt`);
    });

    await test.step("press the right arrow, then Enter", async () => {
      await page.keyboard.press("ArrowRight");
      await expect(tab(page, "Gemini app")).toBeFocused();
      await expect(tabPanel(page, "ChatGPT")).toBeVisible();

      await page.keyboard.press("Enter");
      await expect(tabPanel(page, "Gemini app")).toBeVisible();
      await expect(tabPanel(page, "ChatGPT")).toHaveCount(0);
      await expect(page).toHaveURL(`${routes.connect}#gemini`);
    });

    await test.step("choose Connect in the header, which has no hash", async () => {
      await openConnectFromSiteHeader(page);
      await expect(page).toHaveURL(routes.connect);
      await expect(tabPanel(page, "Claude")).toBeVisible();
    });

    await test.step("open a link to Grok", async () => {
      await page.goto("about:blank");
      await page.goto(`${routes.connect}#grok`);
      await expect(tabPanel(page, "Grok")).toBeVisible();
      await expect(tabPanel(page, "Claude")).toHaveCount(0);
    });

    await test.step("skip to the content, whose hash names no assistant", async () => {
      await page.getByRole("link", { name: "Skip to content" }).press("Enter");
      await expect(page).toHaveURL(`${routes.connect}#main`);
      await expect(tabPanel(page, "Grok")).toBeVisible();
      await expect(tabPanel(page, "Claude")).toHaveCount(0);
    });
  });
});

test.describe("public pages, signed in", () => {
  test("Connect opens in the app from a link to one assistant, the sidebar and the site header", async ({
    page,
  }) => {
    await test.step("open a link to ChatGPT", async () => {
      await page.goto(`${routes.connect}#chatgpt`);
      await expectInAppConnectPage(page);
      await expect(tabPanel(page, "ChatGPT")).toBeVisible();
      await expect(tabPanel(page, "Claude")).toHaveCount(0);
      await expect(page.getByRole("navigation", { name: "Primary" })).toHaveCount(0);
    });

    await test.step("choose Connect in the sidebar of the account page", async () => {
      await page.goto(routes.account);
      await expect(sidebarConnectLink(page)).not.toHaveAttribute("aria-current");
      await sidebarConnectLink(page).click();
      await expectInAppConnectPage(page);
      await expect(tabPanel(page, "Claude")).toBeVisible();
    });

    await test.step("choose Connect in a public page's header once its links are prefetched", async () => {
      await page.goto(routes.changelog);
      await page.waitForLoadState("networkidle");
      await openConnectFromSiteHeader(page);
      await expectInAppConnectPage(page);
    });
  });

  test("the changelog shows Account in place of Log in and Sign up", async ({ page }) => {
    await page.goto(routes.changelog);

    const header = page.getByRole("navigation", { name: "Primary" });
    await expect(header.getByRole("link", { name: "Account" })).toHaveAttribute(
      "href",
      routes.account,
    );
    await expect(page.getByRole("link", { name: "Log in" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Sign up" })).toHaveCount(0);
  });
});

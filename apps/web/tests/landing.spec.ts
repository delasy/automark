import { emails, GITHUB_REPOSITORY_URL, MCP_URL, routes } from "@huglead/shared/constants";
import type { Locator, Page } from "@playwright/test";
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

function heroConnectButton(page: Page): Locator {
  return page.getByRole("button", { name: "Connect Huglead" }).first();
}

test.describe("landing page", () => {
  test.use({ storageState: SIGNED_OUT });

  test("leads from the page to sign up and the refund policy", async ({ page }) => {
    await page.goto(routes.home);

    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    const main = page.getByRole("main");
    await expect(main.getByRole("link", { name: "Powered by Context.dev" })).toHaveAttribute(
      "href",
      "https://context.dev",
    );
    for (const [region, button] of [
      ["See who is asking before you pay", "Find my first leads"],
      ["One plan, no limit on leads", "Get started"],
      ["See who is asking for what you sell", "Find my first leads"],
    ] as const) {
      const section = main.getByRole("region", { name: region });
      await expect(section.getByRole("link", { name: button })).toHaveAttribute(
        "href",
        routes.signup,
      );
    }
    await expect(main.getByRole("link", { name: /refund/i })).toHaveAttribute(
      "href",
      routes.refunds,
    );
  });

  test("names the outreach section as something that comes soon", async ({ page }) => {
    await page.goto(routes.home);

    await expect(
      page.getByRole("region", { name: "Soon: Your agent reaches out on LinkedIn, X and email" }),
    ).toBeVisible();
  });

  test("a tapped question joins the chat with its answer and leaves the row below", async ({
    page,
  }) => {
    await page.goto(routes.home);

    const faq = page.getByRole("region", { name: "Questions to ask before you sign up" });
    const chat = faq.getByRole("list").first();
    const preview = faq.getByRole("button", { name: "Can I see leads before I pay?" });
    const assistants = faq.getByRole("button", { name: "Which assistants can I use?" });
    await expect(chat.getByRole("heading")).toHaveCount(3);
    await expectHydrated(preview, "the first question to ask");

    await preview.click();
    await expect(chat.getByRole("heading")).toHaveCount(4);
    await expect(chat.getByRole("heading").last()).toHaveText("Can I see leads before I pay?");
    await expect(chat.getByText("You get one free search")).toBeVisible();
    await expect(preview).toHaveCount(0);
    await expect(assistants).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(chat.getByRole("heading").last()).toHaveText("Which assistants can I use?");
    await expect(faq.getByRole("button", { name: "What does it cost?" })).toBeFocused();
  });

  test("gives every element its own id, so each logo finds its own mask", async ({ page }) => {
    await page.goto(routes.home);
    await expect(heroConnectButton(page)).toBeVisible();

    const repeated = await page.locator("[id]").evaluateAll((elements) => {
      const ids = elements.map(({ id }) => id);

      return ids.filter((id, index) => ids.indexOf(id) !== index);
    });
    expect(repeated).toEqual([]);
  });

  for (const width of [430, 600]) {
    test(`the closing photo reaches both edges of a ${width}px screen`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(routes.home);

      const closing = page.getByRole("region", { name: "See who is asking for what you sell" });
      const { left, right } = await closing
        .getByRole("img")
        .first()
        .evaluate((photo) => {
          const box = photo.getBoundingClientRect();

          return { left: box.left, right: box.right };
        });
      expect(left).toBeLessThanOrEqual(0);
      expect(right).toBeGreaterThanOrEqual(width);
    });
  }

  test("links the header to pricing, connect, the changelog, GitHub and the auth pages", async ({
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
    await expect(header.getByRole("link", { name: "Star Huglead on GitHub" })).toHaveAttribute(
      "href",
      GITHUB_REPOSITORY_URL,
    );
    await expect(header.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      routes.login,
    );
    await expect(header.getByRole("link", { name: "Get started" })).toHaveAttribute(
      "href",
      routes.signup,
    );
  });

  test("the header keeps only the home, pricing and auth links once the page scrolls", async ({
    page,
  }) => {
    await page.goto(routes.home);

    const header = page.getByRole("navigation", { name: "Primary" });
    const pricing = header.getByRole("link", { name: "Pricing" });
    const connect = header.getByRole("link", { name: "Connect" });
    const stars = header.getByRole("link", { name: "Star Huglead on GitHub" });
    await expect(connect).toBeVisible();
    await expectHydrated(connect, "the header");
    await connect.focus();

    await test.step("scroll down", async () => {
      await page.mouse.wheel(0, 600);
      await expect(connect).toHaveCount(0);
      await expect(stars).toHaveCount(0);
      await expect(header.getByRole("link", { name: "Huglead home" })).toBeFocused();
      await expect(pricing).toHaveCount(1);
      await expect(pricing).toBeVisible();
      await expect(header.getByRole("link", { name: "Sign in" })).toBeVisible();
      await expect(header.getByRole("link", { name: "Get started" })).toBeVisible();
    });

    await test.step("scroll back to the top", async () => {
      await pricing.focus();
      await page.mouse.wheel(0, -600);
      await expect(connect).toBeVisible();
      await expect(stars).toBeVisible();
      await expect(header.getByRole("link", { name: "Huglead home" })).toBeFocused();
    });
  });

  test("a phone gets the header links in a menu that Escape, a tap outside or a choice closes", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(routes.home);

    const header = page.getByRole("navigation", { name: "Primary" });
    const menuButton = header.getByRole("button", { name: "Menu" });
    const pricing = header.getByRole("link", { name: "Pricing" });
    await expect(pricing).toHaveCount(0);

    await expectHydrated(menuButton, "the menu button");
    await menuButton.click();
    await expect(pricing).toBeVisible();
    await expect(header.getByRole("link", { name: "Connect" })).toBeVisible();
    await expect(header.getByRole("link", { name: "Changelog" })).toBeVisible();
    await expect(header.getByRole("link", { name: "Sign in" })).toBeVisible();
    await expect(header.getByRole("link", { name: "Get started" })).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(pricing).toHaveCount(0);
    await expect(menuButton).toBeFocused();

    await menuButton.click();
    await page.getByRole("main").getByText("five real leads free").first().click();
    await expect(pricing).toHaveCount(0);
    await expect(menuButton).toBeFocused();

    await menuButton.click();
    await pricing.click();
    await expect(page).toHaveURL(routes.pricing);
  });

  test("the connect menu answers the keyboard and leads to an assistant's steps", async ({
    page,
  }) => {
    await page.goto(routes.home);

    const button = heroConnectButton(page);
    const menu = page.getByRole("menu", { name: "Connect Huglead" });
    const row = (name: string) => menu.getByRole("menuitem", { name });

    await test.step("open it with the down arrow and close it with Escape", async () => {
      await button.press("ArrowDown");
      await expect(row("Claude")).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);
      await expect(button).toBeFocused();
    });

    await test.step("move through the rows", async () => {
      await page.keyboard.press("Enter");
      await expect(row("Claude")).toBeFocused();
      await page.keyboard.press("ArrowUp");
      await expect(row("Copy prompt for another agent")).toBeFocused();
      await page.keyboard.press("Home");
      await page.keyboard.press("ArrowDown");
      await expect(row("ChatGPT")).toBeFocused();
    });

    await test.step("choose ChatGPT", async () => {
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`${routes.connect}#chatgpt`);
      await expect(tabPanel(page, "ChatGPT")).toBeVisible();
    });
  });

  test("the connect menu copies a prompt for an agent that is not on the list", async ({
    context,
    page,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto(routes.home);

    await heroConnectButton(page).click();
    await page.getByRole("menuitem", { name: "Copy prompt for another agent" }).click();

    await expect(page.getByRole("menuitem", { name: "Copied" })).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: "Copied" })).toHaveCount(1);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
      `Add this remote MCP server to yourself, named huglead: ${MCP_URL}\n`,
    );
  });

  test("shows the prompt when the browser refuses the clipboard", async ({ context, page }) => {
    await context.grantPermissions([]);
    await page.goto(routes.home);

    await heroConnectButton(page).click();
    await page.getByRole("menuitem", { name: "Copy prompt for another agent" }).click();

    await expect(page.getByRole("status").filter({ hasText: "copy it by hand" })).toHaveCount(1);
    await expect
      .poll(() => page.evaluate(() => window.getSelection()?.toString()))
      .toContain(MCP_URL);
  });

  test("links the footer to the product and legal pages, GitHub and the mail addresses", async ({
    page,
  }) => {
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
    await expect(footer.getByRole("link", { name: "Connect" })).toHaveAttribute(
      "href",
      routes.connect,
    );
    await expect(footer.getByRole("link", { name: "Changelog" })).toHaveAttribute(
      "href",
      routes.changelog,
    );
    await expect(footer.getByRole("link", { name: "GitHub" })).toHaveAttribute(
      "href",
      GITHUB_REPOSITORY_URL,
    );
    for (const email of [emails.hello, emails.support]) {
      await expect(footer.getByRole("link", { name: email })).toHaveAttribute(
        "href",
        `mailto:${email}`,
      );
    }
    await expect(footer.getByRole("button", { name: "Cookie settings" })).toBeVisible();
  });

  test("sends the hero call to action to the signup page", async ({ page }) => {
    await page.goto(routes.home);

    await page.getByRole("main").getByRole("link", { name: "Find my first leads" }).first().click();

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

test.describe("landing page without JavaScript", () => {
  test.use({ javaScriptEnabled: false, storageState: SIGNED_OUT });

  test("shows every question with its answer", async ({ page }) => {
    await page.goto(routes.home);

    const faq = page.getByRole("region", { name: "Questions to ask before you sign up" });
    const answered = faq.getByRole("listitem").filter({ has: page.getByRole("heading") });
    await expect(answered).toHaveCount(7);
    for (const entry of await answered.all()) {
      await expect(entry.getByRole("paragraph")).toBeVisible();
    }
    await expect(faq.getByRole("button")).toHaveCount(0);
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

  for (const path of [routes.home, routes.pricing, routes.changelog]) {
    test(`the header of ${path} shows Account in place of the links to log in and sign up`, async ({
      page,
    }) => {
      await page.goto(path);

      const header = page.getByRole("navigation", { name: "Primary" });
      await expect(header.getByRole("link", { name: "Account" })).toHaveAttribute(
        "href",
        routes.account,
      );
      await expect(
        header.getByRole("link", { name: /^(?:log in|sign in|sign up|get started)$/iu }),
      ).toHaveCount(0);
    });
  }
});

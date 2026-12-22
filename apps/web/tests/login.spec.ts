import { routes } from "@automark/shared/constants";
import { withReturnPath } from "@automark/shared/utils";
import type { Locator, Page, Request } from "@playwright/test";
import * as z from "zod";
import { apiBaseUrl, expect, test, webOrigin } from "./fixtures";
import { recordHydrationErrors } from "./support/hydration";
import { submitLoginForm } from "./support/subject";

const GOOGLE_SIGN_IN = /accounts\.google\.com/u;
const GOOGLE_UNREGISTERED_ERROR = "signup_disabled";
const GOOGLE_SIGN_IN_PATH = "/api/auth/sign-in/social";

const GoogleReturnBodySchema = z.object({ callbackURL: z.string(), errorCallbackURL: z.string() });
const RETURN_PAGE = `${routes.account}?tab=one`;

const NOT_REGISTERED =
  "this account isn't registered. sign up first, or log in another way and connect Google in your account settings.";

const NO_ACCOUNT = "no account found for this email, sign up instead.";
const GENERIC_LOGIN_ERROR = "email or password are incorrect.";
const INVALID_EMAIL = "enter a valid email";
const EMAIL_FIELD_NAME = /^(work )?email\b/u;

interface AuthFirstStep {
  heading: string;
  route: string;
}

const SERVER_RENDERED_AUTH_STEPS: ReadonlyArray<AuthFirstStep> = [
  { heading: "reset your password", route: routes.forgotPassword },
  { heading: "check your inbox", route: routes.loginLinkSent },
];

const REDUCED_MOTION_AUTH_STEPS: ReadonlyArray<AuthFirstStep> = [
  { heading: "log in to your Automark account", route: routes.login },
  { heading: "create your Automark account", route: routes.signup },
  ...SERVER_RENDERED_AUTH_STEPS,
];

interface StepPose {
  opacity: number;
  shifted: boolean;
}

async function stepPose(element: Locator): Promise<StepPose> {
  return element.evaluate((node) => {
    let opacity = 1;
    let shifted = false;

    for (let current: Element | null = node; current !== null; current = current.parentElement) {
      const style = getComputedStyle(current);
      opacity *= Number(style.opacity);
      shifted ||= style.transform !== "none";
    }

    return { opacity, shifted };
  });
}

function loginHeading(page: Page): Locator {
  return page.getByRole("heading", { name: "log in to your Automark account", exact: true });
}

function emailField(page: Page): Locator {
  return page.getByRole("textbox", { name: EMAIL_FIELD_NAME });
}

async function submitEmailStep(page: Page, email: string): Promise<void> {
  await page.getByRole("button", { name: "continue with email", exact: true }).click();
  await expect(emailField(page), "the email step should start empty").toHaveValue("");
  await emailField(page).fill(email);
  await page.getByRole("button", { name: "continue", exact: true }).click();
}

function isGoogleSignInRequest(request: Request): boolean {
  return request.method() === "POST" && request.url() === `${apiBaseUrl}${GOOGLE_SIGN_IN_PATH}`;
}

test.describe("Login page (guest)", () => {
  test.beforeEach(async ({ context }) => {
    await context.clearCookies();
  });

  test("hydrates without a mismatch", async ({ page }) => {
    const hydrationErrors = recordHydrationErrors(page);

    await page.goto(routes.login);

    await expect(loginHeading(page)).toBeVisible();
    await expect(page.getByRole("button", { name: "continue with email" })).toBeVisible();
    expect(hydrationErrors, "the login page should hydrate cleanly").toEqual([]);
  });

  test("the Google button initiates the Google OAuth redirect", async ({ page }) => {
    await page.route(/accounts\.google\.com/, (route) => route.abort());
    await page.goto(routes.login);

    const googleRedirect = page.waitForRequest(/accounts\.google\.com/);
    await page.getByRole("button", { name: "continue with Google" }).click();

    const request = await googleRedirect;
    expect(request.url(), "the button should send the browser to Google").toContain(
      "accounts.google.com",
    );
  });

  test("opened to come back to a page, continue with Google returns there, a refused Google return keeps the page, and a password sign-in lands on it", async ({
    page,
    testUser,
  }) => {
    await page.goto(withReturnPath(routes.login, RETURN_PAGE));
    await expect(loginHeading(page)).toBeVisible();

    const googleSignIn =
      await test.step("continue with Google, and the browser heads to Google", async () => {
        await page.route(GOOGLE_SIGN_IN, (route) => route.abort());
        const signInRequest = page.waitForRequest(isGoogleSignInRequest);
        const googleRedirect = page.waitForRequest(GOOGLE_SIGN_IN);

        await page.getByRole("button", { name: "continue with Google", exact: true }).click();
        await googleRedirect;

        return GoogleReturnBodySchema.parse((await signInRequest).postDataJSON());
      });

    await test.step("Google's return goes to the page, and a refused one to login keeping it", () => {
      const refused = new URL(googleSignIn.errorCallbackURL);

      expect(googleSignIn.callbackURL, "Google should return to the page").toBe(
        `${webOrigin}${RETURN_PAGE}`,
      );
      expect(`${refused.origin}${refused.pathname}`).toBe(`${webOrigin}${routes.login}`);
      expect(refused.searchParams.get("next"), "a refusal should keep the page").toBe(RETURN_PAGE);
    });

    await test.step("Google returns to the login page refused", async () => {
      const refused = new URL(googleSignIn.errorCallbackURL);
      refused.searchParams.set("error", GOOGLE_UNREGISTERED_ERROR);
      await page.goto(refused.href);

      await expect(page.getByText(NOT_REGISTERED)).toBeVisible();
      await expect(page, "the login page should keep the page to come back to").toHaveURL(
        (url) =>
          url.pathname === routes.login &&
          url.searchParams.get("next") === RETURN_PAGE &&
          !url.searchParams.has("error"),
      );
    });

    await test.step("log in with the email and password, and land on the page", async () => {
      await submitLoginForm(page, testUser.email, testUser.password);
      await expect(page.getByRole("heading", { name: "Account settings" })).toBeVisible();
      await expect(page).toHaveURL((url) => `${url.pathname}${url.search}` === RETURN_PAGE);
    });
  });

  test("an account_not_linked error param surfaces the not-registered toast", async ({ page }) => {
    await page.goto(`${routes.login}?error=account_not_linked`);

    await expect(page.getByText(NOT_REGISTERED)).toBeVisible();
    await expect(page, "the error param should be cleared from the address").toHaveURL(/\/login$/);
  });

  test("a signup_disabled error param surfaces the same not-registered toast", async ({ page }) => {
    await page.goto(`${routes.login}?error=signup_disabled`);

    await expect(page.getByText(NOT_REGISTERED)).toBeVisible();
    await expect(page, "the error param should be cleared from the address").toHaveURL(/\/login$/);
  });

  test("walks the email then password steps, edits the email once, and signs in to the team", async ({
    page,
    testUser,
  }) => {
    await page.goto(routes.login);

    await test.step("enter the email", async () => {
      await submitEmailStep(page, testUser.email);
      await expect(page.getByRole("heading", { name: "enter your password" })).toBeVisible();
      await expect(page.getByText(testUser.email)).toBeVisible();
    });

    await test.step("go back to edit the email", async () => {
      await page.getByRole("button", { name: "back to email", exact: true }).click();
      await expect(page.getByRole("heading", { name: "what's your email?" })).toBeVisible();
      await expect(emailField(page), "editing should keep the typed email").toHaveValue(
        testUser.email,
      );
      await page.getByRole("button", { name: "continue", exact: true }).click();
      await expect(page.getByRole("heading", { name: "enter your password" })).toBeVisible();
    });

    await test.step("enter the password and sign in", async () => {
      await page.getByLabel("password", { exact: true }).fill(testUser.password);
      await page.getByRole("button", { name: "sign in", exact: true }).click();
      await expect(page.getByRole("heading", { name: /^Welcome to /u })).toBeVisible();
      await expect(page, "signing in should leave the login page").not.toHaveURL(/\/login$/);
    });
  });

  test("forgot password? on the password step opens the reset page with the email already filled in", async ({
    page,
    testUser,
  }) => {
    await page.goto(routes.login);

    await test.step("enter the email", async () => {
      await submitEmailStep(page, testUser.email);
      await expect(page.getByRole("heading", { name: "enter your password" })).toBeVisible();
    });

    await test.step("follow forgot password?", async () => {
      await page.getByRole("link", { name: "forgot password?", exact: true }).click();

      await expect(page).toHaveURL((url) => url.pathname === routes.forgotPassword);
      await expect(
        page.getByRole("heading", { name: "reset your password", exact: true }),
      ).toBeVisible();
      await expect(
        emailField(page),
        "the reset form should carry the email from login",
      ).toHaveValue(testUser.email);
      await expect(
        page.getByRole("button", { name: "send reset link", exact: true }),
      ).toBeVisible();
    });
  });

  test("a malformed email shows the error line and marks the field invalid", async ({ page }) => {
    await page.goto(routes.login);
    await page.getByRole("button", { name: "continue with email", exact: true }).click();

    await expect(emailField(page)).toHaveValue("");
    await expect(page.getByText(INVALID_EMAIL, { exact: true })).toHaveCount(0);

    await emailField(page).fill("not-an-email");
    await page.getByRole("button", { name: "continue", exact: true }).click();

    await expect(page.getByText(INVALID_EMAIL, { exact: true })).toBeVisible();
    await expect(emailField(page), "the field should be marked invalid").toHaveAttribute(
      "aria-invalid",
      "true",
    );
    await expect(page.getByRole("heading", { name: "what's your email?" })).toBeVisible();
  });

  test("an unknown email shows the no-account error instead of the login-link screen", async ({
    page,
  }) => {
    await page.goto(routes.login);
    await submitEmailStep(page, `e2e-unknown-${Date.now()}@example.com`);

    await expect(page.getByRole("alert").filter({ hasText: NO_ACCOUNT })).toBeVisible();
    await expect(page, "an unknown email should stay on login").toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: "what's your email?" })).toBeVisible();
  });

  test("shows the generic error for incorrect credentials and stays on login", async ({
    page,
    testUser,
  }) => {
    await page.goto(routes.login);
    await submitLoginForm(page, testUser.email, "wrong-password-1234");

    await expect(page.getByRole("alert").filter({ hasText: GENERIC_LOGIN_ERROR })).toBeVisible();
    await expect(page, "a wrong password should stay on login").toHaveURL(/\/login$/);
  });
});

test.describe("Auth pages with reduced motion (guest)", () => {
  test.beforeEach(async ({ context, page }) => {
    await context.clearCookies();
    await page.emulateMedia({ reducedMotion: "reduce" });
  });

  test("hydrate every first step without a mismatch", async ({ page }) => {
    const hydrationErrors = recordHydrationErrors(page);

    for (const { heading, route } of REDUCED_MOTION_AUTH_STEPS) {
      await page.goto(route);

      await expect(page.getByRole("heading", { name: heading, exact: true }), route).toBeVisible();
      expect(hydrationErrors, `${route} should hydrate cleanly`).toEqual([]);
    }
  });
});

test.describe("Auth pages without JavaScript (guest)", () => {
  test.use({ javaScriptEnabled: false });

  test.beforeEach(async ({ context }) => {
    await context.clearCookies();
  });

  test("serve the first step fully shown and unshifted, as a reduced-motion browser hydrates it", async ({
    page,
  }) => {
    for (const { heading, route } of SERVER_RENDERED_AUTH_STEPS) {
      await page.goto(route);

      const stepHeading = page.getByRole("heading", { name: heading, exact: true });
      await expect(stepHeading, route).toBeVisible();
      expect(await stepPose(stepHeading), `${route} should show its first step without JS`).toEqual(
        {
          opacity: 1,
          shifted: false,
        },
      );
    }
  });
});

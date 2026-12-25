import { e2e, httpStatus, routes } from "@huglead/shared/constants";
import { withReturnPath } from "@huglead/shared/utils";
import type { APIRequestContext, Locator, Page } from "@playwright/test";
import { apiBaseUrl, expect, test, webOrigin } from "./fixtures";
import { CORS_HEADERS } from "./support/cors";
import { emailsSentTo, latestEmailLink } from "./support/mail-outbox";
import {
  acceptAndCreate,
  EMAIL_FIELD_NAME,
  enterEmailStep,
  enterProfileStep,
  TERMS_CHECKBOX_NAME,
  uniqueEmail,
} from "./support/signup";
import {
  fakeTurnstileToken,
  installFakeTurnstile,
  issueTurnstileToken,
  recordCaptchas,
  TURNSTILE_LOAD_ERROR,
  TURNSTILE_URL,
} from "./support/turnstile";

const ALREADY_EXISTS =
  "An account with this email already exists. Log in and connect Google in account settings.";

const ALREADY_REGISTERED = "This email is already registered, log in instead.";
const SIGNUP_GENERIC = "Couldn't create your account, try again.";
const RETURN_PAGE = `${routes.account}?tab=one`;

const CREATE_USER_FAILURE_BODY = JSON.stringify({
  message: "Failed to create user",
  code: "FAILED_TO_CREATE_USER",
});

const SIGN_UP_EMAIL_PATH = "/api/auth/sign-up/email";

const loginHeading = (page: Page) =>
  page.getByRole("heading", { name: "Log in to your Huglead account" });

const EMAIL_UNVERIFIED_URL = `${apiBaseUrl}/api/e2e/users/me/email-unverified`;
const SESSION_CACHE_COOKIE = /session_data$/u;

async function markEmailUnverified(page: Page): Promise<void> {
  const res = await page.context().request.post(EMAIL_UNVERIFIED_URL, {
    headers: {
      Origin: webOrigin,
      [e2e.ORGANIZATION_FIXTURE_ACCESS_HEADER]: e2e.ORGANIZATION_FIXTURE_ACCESS_VALUE,
    },
  });
  expect(res.ok(), `unverifying the email failed: ${await res.text()}`).toBe(true);

  await page.context().clearCookies({ name: SESSION_CACHE_COOKIE });
}

async function verificationEmailCount(apiRequest: APIRequestContext, to: string): Promise<number> {
  return (await emailsSentTo(apiRequest, to)).filter((sent) => sent.kind === "email-verification")
    .length;
}

function createAccountButton(page: Page): Locator {
  return page.getByRole("button", { name: "Create account", exact: true });
}

async function createAccountWithFreshToken(page: Page): Promise<void> {
  await expect(page.getByRole("heading", { name: "Review and accept" })).toBeVisible();
  await page.getByRole("checkbox", { name: TERMS_CHECKBOX_NAME }).check();
  await expect(
    createAccountButton(page),
    "create account waits for the Turnstile widget's token",
  ).toBeDisabled();

  await issueTurnstileToken(page);
  await expect(createAccountButton(page)).toBeEnabled();
  await createAccountButton(page).click();
}

async function submitSignup(page: Page, email: string, name: string): Promise<void> {
  await page.goto(routes.signup);
  await enterEmailStep(page, email);
  await enterProfileStep(page, name);
  await acceptAndCreate(page);
}

test.describe("Signup page (guest)", () => {
  test.beforeEach(async ({ context }) => {
    await context.clearCookies();
  });

  test("the Google button initiates the Google OAuth redirect", async ({ page }) => {
    await page.route(/accounts\.google\.com/, (route) => route.abort());
    await page.goto(routes.signup);

    const main = page.getByRole("main");
    await expect(main.getByRole("link", { name: "terms" })).toHaveAttribute("href", routes.terms);
    await expect(main.getByRole("link", { name: "privacy policy" })).toHaveAttribute(
      "href",
      routes.privacy,
    );

    const googleRedirect = page.waitForRequest(/accounts\.google\.com/);
    await page.getByRole("button", { name: "Sign up with Google" }).click();

    const request = await googleRedirect;
    expect(request.url(), "the button should send the browser to Google").toContain(
      "accounts.google.com",
    );
  });

  test("an account_not_linked error param surfaces the already-exists toast", async ({ page }) => {
    await page.goto(`${routes.signup}?error=account_not_linked`);

    await expect(page.getByText(ALREADY_EXISTS)).toBeVisible();
    await expect(page, "the error param should be cleared from the address").toHaveURL(/\/signup$/);
  });

  test("signs up through the three email steps, then hands off to checkout", async ({
    page,
  }, testInfo) => {
    const email = uniqueEmail(testInfo.parallelIndex);
    const createButton = page.getByRole("button", { name: "Create account", exact: true });

    await test.step("open signup and choose email", async () => {
      await page.goto(routes.signup);
      await expect(
        page.getByRole("heading", { name: "Create your Huglead account", exact: true }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Sign up with email", exact: true }).click();
      await expect(page.getByRole("heading", { name: "What's your email?" })).toBeVisible();
    });

    await test.step("enter the email", async () => {
      const emailField = page.getByRole("textbox", { name: EMAIL_FIELD_NAME });
      await expect(emailField).toHaveValue("");
      await emailField.fill(email);
      await page.getByRole("button", { name: "Continue", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Set up your profile" })).toBeVisible();
    });

    await test.step("enter a name and password", async () => {
      await enterProfileStep(page, "E2E Signup User");
      await expect(page.getByRole("heading", { name: "Review and accept" })).toBeVisible();
    });

    await test.step("go back to the profile and return to review", async () => {
      await page.getByRole("button", { name: "Back to profile", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Set up your profile" })).toBeVisible();
      await page.getByRole("button", { name: "Continue", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Review and accept" })).toBeVisible();
    });

    await test.step("create account stays disabled until the terms are accepted", async () => {
      await expect(createButton, "create account needs the terms accepted").toBeDisabled();
      await page.getByRole("checkbox", { name: TERMS_CHECKBOX_NAME }).check();
      await expect(createButton).toBeEnabled();
    });

    await test.step("create the account", async () => {
      await createButton.click();
      await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
      await expect(page.getByText(email)).toBeVisible();
    });

    await test.step("continue to checkout", async () => {
      await page.getByRole("link", { name: "Continue", exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`${routes.onboarding}$`, "u"));
      await expect(
        page.getByRole("heading", { name: "Billing address", exact: true }),
      ).toBeVisible();
    });
  });

  test("check your inbox resends the verification email with its retry and cooldown feedback, offers no way back to login, and goes back to the email step", async ({
    apiRequest,
    page,
  }, testInfo) => {
    const email = uniqueEmail(testInfo.parallelIndex);
    const sendAgain = page.getByRole("button", { name: "send it again", exact: true });

    await test.step("sign up with email and reach check your inbox", async () => {
      await submitSignup(page, email, "E2E Resend Signup");
      await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Back to login" })).toHaveCount(0);
      await expect
        .poll(() => verificationEmailCount(apiRequest, email), {
          message: "the signup should email a verification link",
        })
        .toBeGreaterThan(0);
    });

    await test.step("send it again once the address already counts as verified, and the caption offers a retry", async () => {
      await sendAgain.click();
      await expect(
        page.getByRole("button", { name: "try again", exact: true }),
        "a refused resend should offer a retry",
      ).toBeEnabled();
    });

    await markEmailUnverified(page);
    const sentBefore = await verificationEmailCount(apiRequest, email);

    await test.step("retry while the address is unverified, and a new verification email goes out", async () => {
      await page.getByRole("button", { name: "try again", exact: true }).click();
      await expect(
        page.getByText(/Resend available in \d+s$/u),
        "a sent email should start the resend cooldown",
      ).toBeVisible();
      await expect(
        page.getByRole("status").filter({ hasText: "Verification email sent" }),
        "a sent email should be announced without the countdown",
      ).toHaveText("Verification email sent");
      await expect
        .poll(() => verificationEmailCount(apiRequest, email), {
          message: "the resend should email a new verification link",
        })
        .toBeGreaterThan(sentBefore);
    });

    await test.step("go back to the email step", async () => {
      await page.getByRole("button", { name: "Back to email", exact: true }).click();
      await expect(page.getByRole("heading", { name: "What's your email?" })).toBeVisible();
      await expect(page.getByRole("textbox", { name: EMAIL_FIELD_NAME })).toBeVisible();
    });

    await test.step("open the resent link, and it continues to checkout", async () => {
      await page.goto(await latestEmailLink(apiRequest, email, "email-verification"));
      await expect(
        page.getByRole("heading", { name: "Billing address", exact: true }),
      ).toBeVisible();
    });
  });

  test("signing up from a login page on the way to a page keeps the page through signup, and the verification link opens it", async ({
    apiRequest,
    page,
  }, testInfo) => {
    const email = uniqueEmail(testInfo.parallelIndex);

    await test.step("open the login page on the way to account settings, and choose sign up", async () => {
      await page.goto(withReturnPath(routes.login, RETURN_PAGE));
      await expect(loginHeading(page)).toBeVisible();
      await page.getByRole("link", { name: "Sign up", exact: true }).click();
      await expect(page).toHaveURL(
        (url) => url.pathname === routes.signup && url.searchParams.get("next") === RETURN_PAGE,
      );
    });

    await test.step("sign up with email", async () => {
      await enterEmailStep(page, email);
      await enterProfileStep(page, "E2E Return Signup");
      await acceptAndCreate(page);
      await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
    });

    await test.step("the inbox screen's continue keeps the page", async () => {
      await expect(page.getByRole("link", { name: "Continue", exact: true })).toHaveAttribute(
        "href",
        RETURN_PAGE,
      );
    });

    await test.step("open the verification link, and it opens the page, where an account that never paid goes to checkout first", async () => {
      const opened = await page.goto(
        await latestEmailLink(apiRequest, email, "email-verification"),
      );
      const landed = new URL(opened?.url() ?? "about:blank");

      expect(
        `${landed.origin}${landed.pathname}${landed.search}`,
        "the link should open the page",
      ).toBe(`${webOrigin}${RETURN_PAGE}`);
      await expect(
        page.getByRole("heading", { name: "Billing address", exact: true }),
      ).toBeVisible();
    });
  });

  test("going back from check your inbox to sign up another email waits for a fresh Turnstile token and never resends the spent one", async ({
    page,
  }, testInfo) => {
    const firstEmail = uniqueEmail(testInfo.parallelIndex);
    const secondEmail = uniqueEmail(testInfo.parallelIndex);
    const captchas = recordCaptchas(page, SIGN_UP_EMAIL_PATH);
    await installFakeTurnstile(page, "on-demand");

    await test.step("sign up with email and reach check your inbox", async () => {
      await page.goto(routes.signup);
      await enterEmailStep(page, firstEmail);
      await enterProfileStep(page, "E2E Turnstile Signup");
      await createAccountWithFreshToken(page);
      await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
      await expect(page.getByText(firstEmail)).toBeVisible();
    });

    await test.step("go back to the email step and continue to review with another email", async () => {
      await page.getByRole("button", { name: "Back to email", exact: true }).click();
      const emailField = page.getByRole("textbox", { name: EMAIL_FIELD_NAME });
      await expect(emailField).toHaveValue(firstEmail);
      await emailField.fill(secondEmail);
      await page.getByRole("button", { name: "Continue", exact: true }).click();
      await enterProfileStep(page, "E2E Turnstile Signup");
    });

    await test.step("create the second account once the widget issues a fresh token", async () => {
      await createAccountWithFreshToken(page);
      await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
      await expect(page.getByText(secondEmail)).toBeVisible();
    });

    expect(captchas, "each account creation carries its own token").toEqual([
      fakeTurnstileToken(1),
      fakeTurnstileToken(2),
    ]);
  });

  test("a blocked Turnstile script says so, and coming back to the review step loads it again", async ({
    page,
  }, testInfo) => {
    const loadError = page.getByRole("alert").filter({ hasText: TURNSTILE_LOAD_ERROR });
    const reviewHeading = page.getByRole("heading", { name: "Review and accept" });
    const returnToReview = async () => {
      await page.getByRole("button", { name: "Back to profile", exact: true }).click();
      await page.getByRole("button", { name: "Continue", exact: true }).click();
      await expect(reviewHeading).toBeVisible();
    };

    await test.step("reach the review step while the script is blocked", async () => {
      await page.route(TURNSTILE_URL, (route) => route.abort());
      await page.goto(routes.signup);
      await enterEmailStep(page, uniqueEmail(testInfo.parallelIndex));
      await enterProfileStep(page, "E2E Blocked Turnstile Signup");
      await expect(reviewHeading).toBeVisible();
      await expect(loadError).toBeVisible();
    });

    await test.step("return to the review step while a blocker answers with an empty script", async () => {
      await page.unroute(TURNSTILE_URL);
      await page.route(TURNSTILE_URL, (route) =>
        route.fulfill({ body: "", contentType: "text/javascript" }),
      );
      await returnToReview();
      await expect(loadError).toBeVisible();
    });

    await test.step("return to the review step once the script loads, and create account is enabled", async () => {
      await page.unroute(TURNSTILE_URL);
      await returnToReview();
      await expect(loadError).toHaveCount(0);
      await page.getByRole("checkbox", { name: TERMS_CHECKBOX_NAME }).check();
      await expect(createAccountButton(page)).toBeEnabled();
    });
  });

  test("an already-registered email surfaces the specific error, not the generic one", async ({
    page,
    testUser,
  }) => {
    await submitSignup(page, testUser.email, "E2E Duplicate Signup");

    await expect(page.getByRole("alert").filter({ hasText: ALREADY_REGISTERED })).toBeVisible();
    await expect(page.getByText(SIGNUP_GENERIC)).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Review and accept" })).toBeVisible();
  });

  test("a 422 account-creation failure surfaces the generic error, not already-registered, and trying again sends a fresh Turnstile token", async ({
    page,
  }, testInfo) => {
    const captchas = recordCaptchas(page, SIGN_UP_EMAIL_PATH);
    await installFakeTurnstile(page, "on-demand");
    await page.route(`**${SIGN_UP_EMAIL_PATH}`, (route) =>
      route.fulfill({
        status: httpStatus.UNPROCESSABLE_CONTENT,
        contentType: "application/json",
        headers: CORS_HEADERS,
        body: CREATE_USER_FAILURE_BODY,
      }),
    );

    await page.goto(routes.signup);
    await enterEmailStep(page, uniqueEmail(testInfo.parallelIndex));
    await enterProfileStep(page, "E2E Failed Signup");
    await createAccountWithFreshToken(page);

    await expect(page.getByRole("alert").filter({ hasText: SIGNUP_GENERIC })).toBeVisible();
    await expect(page.getByText(ALREADY_REGISTERED)).toHaveCount(0);

    await createAccountWithFreshToken(page);

    await expect
      .poll(() => captchas, { message: "each attempt carries its own token" })
      .toEqual([fakeTurnstileToken(1), fakeTurnstileToken(2)]);
  });

  test("a signup whose connection drops surfaces the generic error, and trying again sends a fresh Turnstile token", async ({
    page,
  }, testInfo) => {
    const captchas = recordCaptchas(page, SIGN_UP_EMAIL_PATH);
    await installFakeTurnstile(page, "on-demand");
    await page.route(`**${SIGN_UP_EMAIL_PATH}`, (route) => route.abort("connectionreset"));

    await page.goto(routes.signup);
    await enterEmailStep(page, uniqueEmail(testInfo.parallelIndex));
    await enterProfileStep(page, "E2E Dropped Signup");
    await createAccountWithFreshToken(page);

    await expect(page.getByRole("alert").filter({ hasText: SIGNUP_GENERIC })).toBeVisible();

    await createAccountWithFreshToken(page);

    await expect
      .poll(() => captchas, { message: "each attempt carries its own token" })
      .toEqual([fakeTurnstileToken(1), fakeTurnstileToken(2)]);
  });
});

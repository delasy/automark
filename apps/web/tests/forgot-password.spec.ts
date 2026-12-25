import { httpStatus, routes } from "@huglead/shared/constants";
import { withReturnPath } from "@huglead/shared/utils";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { expectInAppConnectPage } from "./support/connect-page";
import { CORS_HEADERS } from "./support/cors";
import { emailsSentTo, latestEmailLink } from "./support/mail-outbox";
import {
  createSubjectOrganization,
  disposeSubjects,
  signInStatusViaApi,
  signUpSubject,
  subjectTag,
  submitLoginForm,
  type Subject,
} from "./support/subject";
import {
  fakeTurnstileToken,
  installFakeTurnstile,
  issueTurnstileToken,
  recordCaptchas,
  TURNSTILE_LOAD_ERROR,
  TURNSTILE_URL,
} from "./support/turnstile";

const EMAIL_FIELD_NAME = /^(Work email|Email)\b/u;
const NEW_PASSWORD = "reset-by-email-12345";
const RETURN_PAGE = `${routes.account}?tab=one`;
const REQUEST_RESET_PATH = "/api/auth/request-password-reset";
const RESET_LINK_FAILED = "Couldn't send the reset link, try again.";

async function requestResetLink(page: Page, email: string): Promise<void> {
  await page.goto(routes.forgotPassword);
  const emailField = page.getByRole("textbox", { name: EMAIL_FIELD_NAME });
  await expect(emailField, "the email field should start empty").toHaveValue("");
  await emailField.fill(email);

  const submit = page.getByRole("button", { name: "Send reset link", exact: true });
  await expect(submit, "send reset link should enable once the captcha passes").toBeEnabled();
  await submit.click();

  await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
  await expect(page.getByText(email)).toBeVisible();
}

test.describe("Forgot password page (guest)", () => {
  test.beforeEach(async ({ context }) => {
    await context.clearCookies();
  });

  test("an unknown email shows the same neutral sent screen and no email goes out", async ({
    apiRequest,
    page,
  }) => {
    const email = `e2e-no-account-${subjectTag()}@example.com`;

    await test.step("request a reset link for an address with no account", async () => {
      await requestResetLink(page, email);
      await expect(page.getByText("a reset link is on its way")).toBeVisible();
    });

    await test.step("nothing was sent to that address", async () => {
      expect(
        await emailsSentTo(apiRequest, email),
        "an address with no account should get no email",
      ).toEqual([]);
    });
  });

  test("a refused or dropped request says the link wasn't sent, and each retry sends a fresh Turnstile token until one goes through", async ({
    page,
  }) => {
    const captchas = recordCaptchas(page, REQUEST_RESET_PATH);
    const failure = page.getByRole("alert").filter({ hasText: RESET_LINK_FAILED });
    const sent = page.getByRole("heading", { name: "Check your inbox" });
    const submit = page.getByRole("button", { name: "Send reset link", exact: true });
    const resetRequest = `**${REQUEST_RESET_PATH}`;

    const submitWithFreshToken = async () => {
      await expect(submit, "sending waits for a fresh token").toBeDisabled();
      await issueTurnstileToken(page);
      await submit.click();
    };

    await installFakeTurnstile(page, "on-demand");
    await page.goto(routes.forgotPassword);
    await page
      .getByRole("textbox", { name: EMAIL_FIELD_NAME })
      .fill(`e2e-no-account-${subjectTag()}@example.com`);

    await test.step("the server refuses the token", async () => {
      await page.route(
        resetRequest,
        (route) => route.fulfill({ headers: CORS_HEADERS, json: {}, status: httpStatus.FORBIDDEN }),
        { times: 1 },
      );
      await submitWithFreshToken();
      await expect(failure).toBeVisible();
      await expect(sent).toHaveCount(0);
    });

    await test.step("the connection drops", async () => {
      await page.route(resetRequest, (route) => route.abort("connectionreset"), { times: 1 });
      await submitWithFreshToken();
      await expect(failure).toBeVisible();
      await expect(sent).toHaveCount(0);
    });

    await test.step("the third request goes through", async () => {
      await submitWithFreshToken();
      await expect(sent).toBeVisible();
    });

    expect(captchas, "each request carries its own token").toEqual([
      fakeTurnstileToken(1),
      fakeTurnstileToken(2),
      fakeTurnstileToken(3),
    ]);
  });

  test("a blocked Turnstile script says so, and pressing Enter keeps the message", async ({
    page,
  }) => {
    const loadError = page.getByRole("alert").filter({ hasText: TURNSTILE_LOAD_ERROR });
    const emailField = page.getByRole("textbox", { name: EMAIL_FIELD_NAME });

    await page.route(TURNSTILE_URL, (route) => route.abort());
    await page.goto(routes.forgotPassword);
    await expect(loadError).toBeVisible();

    await emailField.fill(`e2e-no-account-${subjectTag()}@example.com`);
    await emailField.press("Enter");
    await emailField.clear();
    await expect(
      page.getByText("Enter a valid email"),
      "the field is checked on typing only once Enter has submitted the form",
    ).toBeVisible();
    await expect(loadError).toBeVisible();
  });

  test("the back link returns to the login page", async ({ page }) => {
    await page.goto(routes.forgotPassword);

    await page.getByRole("button", { name: "Back to login", exact: true }).click();

    await expect(page, "back to login should open the login page").toHaveURL(/\/login$/);
  });
});

test.describe("Password reset by email (guest)", () => {
  let subject: Subject;

  test.beforeEach(async ({ context }) => {
    await context.clearCookies();
    subject = await signUpSubject(subjectTag(), "Reset");
    await createSubjectOrganization(subject, subject.tag);
  });

  test.afterEach(async () => {
    await disposeSubjects([subject]);
  });

  test("the emailed reset link sets a new password: the new one signs in, the old one and the used link stop working", async ({
    apiRequest,
    page,
  }) => {
    await test.step("request a reset link on the forgot-password page", async () => {
      await requestResetLink(page, subject.email);
    });

    const resetLink = await test.step("the outbox holds a password reset link", () =>
      latestEmailLink(apiRequest, subject.email, "password-reset"));

    await test.step("open the link and set a new password", async () => {
      await page.goto(resetLink);
      await expect(page.getByRole("heading", { name: "Set a new password" })).toBeVisible();
      await page.getByLabel("New password").fill(NEW_PASSWORD);
      await page.getByLabel("Confirm password").fill(NEW_PASSWORD);
      await page.getByRole("button", { name: "Set new password", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Password updated" })).toBeVisible();
    });

    await test.step("continue to log in from the updated screen", async () => {
      await page.getByRole("link", { name: "Continue to log in", exact: true }).click();
      await expect(page).toHaveURL((url) => url.pathname === routes.login);
      await expect(
        page.getByRole("heading", { name: "Log in to your Huglead account", exact: true }),
      ).toBeVisible();
    });

    await test.step("the old password no longer signs in", async () => {
      expect(
        await signInStatusViaApi(subject.email, subject.password),
        "the replaced password should be refused",
      ).toBe(httpStatus.UNAUTHORIZED);
    });

    await test.step("opening the used link again shows the expired-link state", async () => {
      await page.goto(resetLink);
      await expect(page.getByRole("heading", { name: "Reset link expired" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Set a new password" })).toHaveCount(0);
    });

    await test.step("log in with the new password", async () => {
      await page.goto(routes.login);
      await submitLoginForm(page, subject.email, NEW_PASSWORD);
      await expectInAppConnectPage(page);
    });
  });

  test("a reset asked for on the way to a page keeps the page through the emailed link, and logging in with the new password lands there", async ({
    apiRequest,
    page,
  }) => {
    await test.step("on the login page for account settings, enter the email and choose forgot password", async () => {
      await page.goto(withReturnPath(routes.login, RETURN_PAGE));
      await page.getByRole("button", { name: "Continue with email", exact: true }).click();
      const emailField = page.getByRole("textbox", { name: EMAIL_FIELD_NAME });
      await expect(emailField).toHaveValue("");
      await emailField.fill(subject.email);
      await page.getByRole("button", { name: "Continue", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Enter your password" })).toBeVisible();
      await page.getByRole("link", { name: "Forgot password?", exact: true }).click();
      await expect(page).toHaveURL(
        (url) =>
          url.pathname === routes.forgotPassword && url.searchParams.get("next") === RETURN_PAGE,
      );
    });

    await test.step("send the reset link, and the sent screen's link back to login keeps the page", async () => {
      const emailField = page.getByRole("textbox", { name: EMAIL_FIELD_NAME });
      await expect(emailField, "the typed email should carry over").toHaveValue(subject.email);
      const submit = page.getByRole("button", { name: "Send reset link", exact: true });
      await expect(submit).toBeEnabled();
      await submit.click();
      await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Back to login", exact: true })).toHaveAttribute(
        "href",
        "/login?next=%2Faccount%3Ftab%3Done",
      );
    });

    await test.step("open the emailed link and set a new password", async () => {
      await page.goto(await latestEmailLink(apiRequest, subject.email, "password-reset"));
      await expect(page.getByRole("heading", { name: "Set a new password" })).toBeVisible();
      await page.getByLabel("New password").fill(NEW_PASSWORD);
      await page.getByLabel("Confirm password").fill(NEW_PASSWORD);
      await page.getByRole("button", { name: "Set new password", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Password updated" })).toBeVisible();
    });

    await test.step("continue to log in, and land on the page", async () => {
      await page.getByRole("link", { name: "Continue to log in", exact: true }).click();
      await expect(page).toHaveURL(
        (url) => url.pathname === routes.login && url.searchParams.get("next") === RETURN_PAGE,
      );
      await submitLoginForm(page, subject.email, NEW_PASSWORD);
      await expect(page.getByRole("heading", { name: "Account settings" })).toBeVisible();
      await expect(page).toHaveURL((url) => `${url.pathname}${url.search}` === RETURN_PAGE);
    });
  });
});

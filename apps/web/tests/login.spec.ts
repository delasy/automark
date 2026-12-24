import { routes } from "@huglead/shared/constants";
import { withReturnPath } from "@huglead/shared/utils";
import type { Locator, Page, Request } from "@playwright/test";
import * as z from "zod";
import { apiBaseUrl, expect, test, webOrigin } from "./fixtures";
import { startAssistant, type Assistant, type AssistantProtocol } from "./support/assistant";
import { recordHydrationErrors } from "./support/hydration";
import {
  disposeSubjects,
  signUpSubject,
  subjectTag,
  submitLoginForm,
  type Subject,
} from "./support/subject";

const GOOGLE_SIGN_IN = /accounts\.google\.com/u;
const GOOGLE_UNREGISTERED_ERROR = "signup_disabled";
const GOOGLE_SIGN_IN_PATH = "/api/auth/sign-in/social";

const GoogleReturnBodySchema = z.object({ callbackURL: z.string(), errorCallbackURL: z.string() });
const RETURN_PAGE = `${routes.account}?tab=one`;

const NOT_REGISTERED =
  "This account isn't registered. Sign up first, or log in another way and connect Google in your account settings.";

const NO_ACCOUNT = "No account found for this email, sign up instead.";
const GENERIC_LOGIN_ERROR = "Email or password are incorrect.";
const INVALID_EMAIL = "Enter a valid email";
const EMAIL_FIELD_NAME = /^(Work email|Email)\b/u;

const ASSISTANT_PROTOCOLS: ReadonlyArray<AssistantProtocol> = ["auto", "legacy"];

interface AuthFirstStep {
  heading: string;
  route: string;
}

const SERVER_RENDERED_AUTH_STEPS: ReadonlyArray<AuthFirstStep> = [
  { heading: "Reset your password", route: routes.forgotPassword },
  { heading: "Check your inbox", route: routes.loginLinkSent },
];

const REDUCED_MOTION_AUTH_STEPS: ReadonlyArray<AuthFirstStep> = [
  { heading: "Log in to your Huglead account", route: routes.login },
  { heading: "Create your Huglead account", route: routes.signup },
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
  return page.getByRole("heading", { name: "Log in to your Huglead account", exact: true });
}

function emailField(page: Page): Locator {
  return page.getByRole("textbox", { name: EMAIL_FIELD_NAME });
}

async function submitEmailStep(page: Page, email: string): Promise<void> {
  await page.getByRole("button", { name: "Continue with email", exact: true }).click();
  await expect(emailField(page), "the email step should start empty").toHaveValue("");
  await emailField(page).fill(email);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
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
    await expect(page.getByRole("button", { name: "Continue with email" })).toBeVisible();
    expect(hydrationErrors, "the login page should hydrate cleanly").toEqual([]);
  });

  test("the Google button offers a retry when its request is dropped, then initiates the Google OAuth redirect", async ({
    page,
  }) => {
    const google = page.getByRole("button", { name: "Continue with Google", exact: true });
    await page.route(GOOGLE_SIGN_IN, (route) => route.abort());
    await page.route(`**${GOOGLE_SIGN_IN_PATH}`, (route) => route.abort("connectionreset"), {
      times: 1,
    });
    await page.goto(routes.login);

    await google.click();
    await expect(
      page.getByText("Couldn't continue with Google, try again.", { exact: true }),
    ).toBeVisible();
    await expect(google, "a dropped request should give the button back").toBeEnabled();

    const googleRedirect = page.waitForRequest(GOOGLE_SIGN_IN);
    await google.click();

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

        await page.getByRole("button", { name: "Continue with Google", exact: true }).click();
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

  test("walks the email then password steps, edits the email once, and signs in to the app", async ({
    page,
    testUser,
  }) => {
    await page.goto(routes.login);

    await test.step("enter the email", async () => {
      await submitEmailStep(page, testUser.email);
      await expect(page.getByRole("heading", { name: "Enter your password" })).toBeVisible();
      await expect(page.getByText(testUser.email)).toBeVisible();
    });

    await test.step("go back to edit the email", async () => {
      await page.getByRole("button", { name: "Back to email", exact: true }).click();
      await expect(page.getByRole("heading", { name: "What's your email?" })).toBeVisible();
      await expect(emailField(page), "editing should keep the typed email").toHaveValue(
        testUser.email,
      );
      await page.getByRole("button", { name: "Continue", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Enter your password" })).toBeVisible();
    });

    await test.step("enter the password and sign in", async () => {
      await page.getByLabel("Password", { exact: true }).fill(testUser.password);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(page, "a paid account should land on connect").toHaveURL(
        (url) => url.pathname === routes.connect,
      );
    });
  });

  test("forgot password? on the password step opens the reset page with the email already filled in", async ({
    page,
    testUser,
  }) => {
    await page.goto(routes.login);

    await test.step("enter the email", async () => {
      await submitEmailStep(page, testUser.email);
      await expect(page.getByRole("heading", { name: "Enter your password" })).toBeVisible();
    });

    await test.step("follow forgot password?", async () => {
      await page.getByRole("link", { name: "Forgot password?", exact: true }).click();

      await expect(page).toHaveURL((url) => url.pathname === routes.forgotPassword);
      await expect(
        page.getByRole("heading", { name: "Reset your password", exact: true }),
      ).toBeVisible();
      await expect(
        emailField(page),
        "the reset form should carry the email from login",
      ).toHaveValue(testUser.email);
      await expect(
        page.getByRole("button", { name: "Send reset link", exact: true }),
      ).toBeVisible();
    });
  });

  test("a malformed email shows the error line and marks the field invalid", async ({ page }) => {
    await page.goto(routes.login);
    await page.getByRole("button", { name: "Continue with email", exact: true }).click();

    await expect(emailField(page)).toHaveValue("");
    await expect(page.getByText(INVALID_EMAIL, { exact: true })).toHaveCount(0);

    await emailField(page).fill("not-an-email");
    await page.getByRole("button", { name: "Continue", exact: true }).click();

    await expect(page.getByText(INVALID_EMAIL, { exact: true })).toBeVisible();
    await expect(emailField(page), "the field should be marked invalid").toHaveAttribute(
      "aria-invalid",
      "true",
    );
    await expect(page.getByRole("heading", { name: "What's your email?" })).toBeVisible();
  });

  test("an unknown email shows the no-account error instead of the login-link screen", async ({
    page,
  }) => {
    await page.goto(routes.login);
    await submitEmailStep(page, `e2e-unknown-${Date.now()}@example.com`);

    await expect(page.getByRole("alert").filter({ hasText: NO_ACCOUNT })).toBeVisible();
    await expect(page, "an unknown email should stay on login").toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: "What's your email?" })).toBeVisible();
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

test.describe("Login page (sent by an assistant)", () => {
  const assistantName = "E2E Assistant";
  let assistant: Assistant;
  let unpaid: Subject;

  test.beforeEach(async ({ context }) => {
    await context.clearCookies();
    assistant = await startAssistant(assistantName);
    unpaid = await signUpSubject(subjectTag(), "Unpaid");
  });

  test.afterEach(async () => {
    await assistant.close();
    await disposeSubjects([unpaid]);
  });

  async function returnedParams(page: Page): Promise<URLSearchParams> {
    await expect(page).toHaveURL((url) => `${url.origin}${url.pathname}` === assistant.returnUrl);

    const { searchParams } = new URL(page.url());
    expect(searchParams.get("state"), "the assistant should get its own state back").toBe(
      assistant.state,
    );
    return searchParams;
  }

  test("signs in and answers it: cancel, start an expired request again, switch to an account without a plan, allow, and the assistant works", async ({
    page,
    testUser,
  }) => {
    const consentHeading = page.getByRole("heading", {
      name: `Connect ${assistantName} to Huglead`,
      exact: true,
    });
    const allow = page.getByRole("button", { name: "Allow", exact: true });
    const askForSignIn = assistant.requestUrl({ max_age: "0", prompt: "login" });

    await test.step("open a link from an assistant we don't know, signed out, and learn what to do", async () => {
      await page.goto(assistant.requestUrl({ client_id: "unknown-client" }));

      await expect(page.getByRole("heading", { name: "This request didn't work" })).toBeVisible();
      await expect(page).toHaveURL((url) => url.pathname === routes.oauthError);
    });

    await test.step("open the assistant's link signed out, log in, and land on its request", async () => {
      await page.goto(askForSignIn);
      await expect(loginHeading(page)).toBeVisible();
      await submitLoginForm(page, testUser.email, testUser.password);

      await expect(consentHeading).toBeVisible();
      await expect(page.getByText(testUser.email, { exact: true })).toBeVisible();
      await expect(page.getByText("an app on this computer", { exact: true })).toBeVisible();
    });

    await test.step("cancel, and the assistant hears the request was denied", async () => {
      await page.getByRole("button", { name: "Cancel", exact: true }).click();

      const params = await returnedParams(page);
      expect(params.get("error")).toBe("access_denied");
      expect(params.has("code")).toBe(false);
    });

    await test.step("answer a request whose signature no longer holds, and start it again", async () => {
      await page.goto(askForSignIn);
      await expect(consentHeading, "a cancelled request should be asked again").toBeVisible();

      const expired = new URL(page.url());
      expired.searchParams.set("exp", "1");
      await page.goto(expired.href);
      await allow.click();
      await expect(page.getByRole("heading", { name: "This request expired" })).toBeVisible();

      await page.getByRole("link", { name: "Try again", exact: true }).click();
      await expect(consentHeading).toBeVisible();
    });

    await test.step("switch account, and the same request offers checkout first", async () => {
      await page.getByRole("button", { name: "Switch account", exact: true }).click();
      await expect(loginHeading(page)).toBeVisible();
      await submitLoginForm(page, unpaid.email, unpaid.password);

      await expect(consentHeading).toBeVisible();
      await expect(page.getByText(unpaid.email, { exact: true })).toBeVisible();
      await expect(allow).toHaveCount(0);

      const checkout = page.getByRole("link", { name: "Continue to checkout", exact: true });
      const target = new URL((await checkout.getAttribute("href")) ?? "", webOrigin);
      const next = new URL(target.searchParams.get("next") ?? "", webOrigin);
      expect(target.pathname).toBe(routes.onboarding);
      expect(next.pathname, "checkout should come back to the request").toBe(routes.oauthSignIn);
      expect(next.searchParams.get("state")).toBe(assistant.state);
    });

    await test.step("skip checkout with a double-click, which agrees to nothing yet", async () => {
      await page.getByRole("button", { name: "Connect now, pay later", exact: true }).dblclick();
      await expect(allow).toBeEnabled();
      await expect(consentHeading).toBeVisible();
    });

    await test.step("allow, and the assistant receives a code", async () => {
      await allow.click();

      const params = await returnedParams(page);
      expect(params.get("code"), "the assistant should receive a code").toBeTruthy();
      expect(params.has("error")).toBe(false);
      await assistant.finishSignIn(params);
    });

    for (const protocol of ASSISTANT_PROTOCOLS) {
      await test.step(`the assistant lists the tools and gets a checkout link (${protocol} protocol)`, async () => {
        const client = await assistant.open(protocol);
        const { tools } = await client.listTools();

        expect(tools.map(({ name }) => name)).toContain("get_started");
        expect(await assistant.answerFrom(client, "get_started")).toMatchObject({
          checkout_url: `${webOrigin}${routes.onboarding}`,
          plan: "none",
        });
        await client.close();
      });
    }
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

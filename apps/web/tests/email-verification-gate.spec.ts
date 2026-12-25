import { routes } from "@huglead/shared/constants";
import type { APIRequestContext, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { emailsSentTo } from "./support/mail-outbox";
import { expectNotFoundPage } from "./support/not-found";
import type { ActiveOrganization } from "./support/organization";
import {
  createSubjectOrganization,
  disposeSubjects,
  openSubjectPage,
  signUpSubject,
  subjectTag,
  type Subject,
} from "./support/subject";

const EMAIL_UNVERIFIED_PATH = "/api/e2e/users/me/email-unverified";
const SESSION_CACHE_COOKIE = /session_data$/u;

async function verificationLinks(apiRequest: APIRequestContext, to: string): Promise<string[]> {
  return (await emailsSentTo(apiRequest, to)).flatMap((email) =>
    email.kind === "email-verification" && email.url !== null ? [email.url] : [],
  );
}

test.describe("Email verification gate (new account)", () => {
  let subject: Subject;
  let organization: ActiveOrganization;

  test.beforeEach(async () => {
    subject = await signUpSubject(subjectTag(), "Verify");
    organization = await createSubjectOrganization(subject, subject.tag);

    const unverified = await subject.apiRequest.post(EMAIL_UNVERIFIED_PATH);
    expect(unverified.ok(), `unverifying the email failed: ${await unverified.text()}`).toBe(true);
  });

  test.afterEach(async () => {
    await disposeSubjects([subject]);
  });

  test("an unverified account is blocked, resends the link, and opening it in another tab lands on the blocked page and unlocks the app in both", async ({
    apiRequest,
    browser,
  }) => {
    const { context, page } = await openSubjectPage(browser, subject);
    const gateHeading = page.getByRole("heading", { name: "Verify your email", exact: true });
    const organizationHeading = (scope: Page) =>
      scope.getByRole("heading", { name: "Huglead works inside your assistant", exact: true });
    const blockedPage = `${routes.organizationHome(organization.slug)}?tab=members`;

    try {
      await context.clearCookies({ name: SESSION_CACHE_COOKIE });

      await test.step("the app is blocked behind the verification screen", async () => {
        await page.goto(blockedPage);
        await expect(gateHeading).toBeVisible();
        await expect(page.getByText(subject.email)).toBeVisible();
        await expect(organizationHeading(page)).toHaveCount(0);
      });

      const sentBefore = (await verificationLinks(apiRequest, subject.email)).length;

      await test.step("resend while the connection drops, and the button offers a retry", async () => {
        await page.route(
          "**/api/auth/send-verification-email",
          (route) => route.abort("connectionreset"),
          { times: 1 },
        );
        await page.getByRole("button", { name: "Resend verification email" }).click();
        await expect(
          page.getByRole("button", { name: "Couldn't resend, try again" }),
          "a dropped resend should offer a retry",
        ).toBeEnabled();
      });

      await test.step("resend the verification email", async () => {
        await page.getByRole("button", { name: "Couldn't resend, try again" }).click();
        await expect(
          page.getByRole("button", { name: "Verification email sent" }),
          "a sent email should pause resending",
        ).toBeDisabled();
        await expect(
          page.getByText(/^Resend available in \d+s$/u),
          "a sent email should start the resend cooldown",
        ).toBeVisible();
      });

      const verifyLink = await test.step("a new verification link is in the outbox", async () => {
        await expect
          .poll(async () => (await verificationLinks(apiRequest, subject.email)).length, {
            message: "the resend should email a new verification link",
          })
          .toBeGreaterThan(sentBefore);

        const [newest] = await verificationLinks(apiRequest, subject.email);
        expect(newest, "the newest verification email should carry a link").toBeDefined();
        return newest ?? "";
      });

      await test.step("open the link in another tab and land on the blocked page", async () => {
        const linkTab = await context.newPage();
        await linkTab.goto(verifyLink);
        await expect(organizationHeading(linkTab)).toBeVisible();
        await expect(linkTab, "the link should return to the page it was sent from").toHaveURL(
          (url) => `${url.pathname}${url.search}` === blockedPage,
        );
        await expect(
          linkTab.getByRole("heading", { name: "Verify your email", exact: true }),
        ).toHaveCount(0);
        await linkTab.close();
      });

      await test.step("coming back to the first tab shows the app instead of the block", async () => {
        await page.bringToFront();
        await page.evaluate(() => window.dispatchEvent(new Event("focus")));
        await expect(organizationHeading(page)).toBeVisible();
        await expect(gateHeading).toHaveCount(0);
      });
    } finally {
      await context.close();
    }
  });

  test("an unverified account logs out from the verification screen to the login page, and its session is gone", async ({
    browser,
  }) => {
    const { context, page } = await openSubjectPage(browser, subject);
    const gateHeading = page.getByRole("heading", { name: "Verify your email", exact: true });
    const loginHeading = page.getByRole("heading", {
      name: "Log in to your Huglead account",
      exact: true,
    });
    const logOut = page.getByRole("button", { name: "Log out", exact: true });

    try {
      await context.clearCookies({ name: SESSION_CACHE_COOKIE });

      await test.step("the app is blocked behind the verification screen", async () => {
        await page.goto(routes.organizationHome(organization.slug));
        await expect(gateHeading).toBeVisible();
      });

      await test.step("log out while the connection drops, and the button offers a retry", async () => {
        await page.route("**/api/auth/sign-out", (route) => route.abort("connectionreset"), {
          times: 1,
        });
        await logOut.click();
        await expect(page.getByText("Couldn't log out, try again.", { exact: true })).toBeVisible();
        await expect(logOut, "a dropped log-out should give the button back").toBeEnabled();
        await expect(gateHeading).toBeVisible();
      });

      await test.step("log out", async () => {
        await logOut.click();
        await expect(page).toHaveURL((url) => url.pathname === routes.login);
        await expect(loginHeading).toBeVisible();
      });

      await test.step("opening the organization again finds no session: a signed-out visitor's not-found page, not the verification screen", async () => {
        await page.goto(routes.organizationHome(organization.slug));
        await expectNotFoundPage(page);
        await expect(gateHeading).toHaveCount(0);
      });
    } finally {
      await context.close();
    }
  });
});

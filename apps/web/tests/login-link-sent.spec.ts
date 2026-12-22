import { routes } from "@automark/shared/constants";
import { LoginMethodResponseSchema } from "@automark/shared/dtos";
import type { Page } from "@playwright/test";
import * as z from "zod";
import { expect, test } from "./fixtures";
import { latestEmailLink } from "./support/mail-outbox";
import {
  createSubjectTeam,
  disposeSubjects,
  signUpSubject,
  subjectTag,
  type Subject,
} from "./support/subject";
import type { ActiveTeam } from "./support/team";

const LOGIN_HEADING = "log in to your Automark account";
const RETURN_PAGE = `${routes.account}?tab=one`;

const PASSWORD_PROVIDER_ID = "credential";

const loginHeading = (page: Page) => page.getByRole("heading", { name: LOGIN_HEADING });

const welcomeHeading = (page: Page, team: ActiveTeam) =>
  page.getByRole("heading", { name: `Welcome to ${team.name}`, exact: true });

const LinkedAccountsSchema = z.array(z.object({ id: z.string(), providerId: z.string() }));

async function removePassword(subject: Subject): Promise<void> {
  const listed = await subject.apiRequest.get("/api/auth/list-accounts");
  expect(listed.ok(), `listing the subject's sign-in methods failed: ${await listed.text()}`).toBe(
    true,
  );

  const password = LinkedAccountsSchema.parse(await listed.json()).find(
    (account) => account.providerId === PASSWORD_PROVIDER_ID,
  );

  if (password === undefined) {
    throw new Error(`${subject.email} has no password to remove`);
  }

  const unlinked = await subject.apiRequest.post("/api/auth/unlink-account", {
    data: { accountId: password.id },
  });
  expect(unlinked.ok(), `removing the subject's password failed: ${await unlinked.text()}`).toBe(
    true,
  );
}

test.describe("Login link sent page (guest)", () => {
  test.beforeEach(async ({ context }) => {
    await context.clearCookies();
  });

  test("the back-to-login link routes to the login page", async ({ page }) => {
    await page.goto(routes.loginLinkSent);

    await page.getByRole("link", { name: "back to login", exact: true }).click();

    await expect(page, "back to login should open the login page").toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: LOGIN_HEADING })).toBeVisible();
  });
});

test.describe("Login by emailed link (guest)", () => {
  let subject: Subject;
  let team: ActiveTeam;

  test.beforeEach(async ({ context }) => {
    await context.clearCookies();
    subject = await signUpSubject(subjectTag(), "Link");
    team = await createSubjectTeam(subject, subject.tag);
  });

  test.afterEach(async () => {
    await disposeSubjects([subject]);
  });

  test("an emailed login link signs in once, and reopening the used link says the link no longer works", async ({
    apiRequest,
    context,
    page,
  }) => {
    await test.step("ask for a login link the way the login page does", async () => {
      await removePassword(subject);

      const sent = await subject.apiRequest.post("/api/login-method", {
        data: { email: subject.email },
      });
      expect(sent.ok(), `asking for a login link failed: ${await sent.text()}`).toBe(true);
      expect(LoginMethodResponseSchema.parse(await sent.json()).data.method).toBe(
        "magic_link_sent",
      );
    });

    const loginLink = await test.step("the outbox holds the login link", () =>
      latestEmailLink(apiRequest, subject.email, "magic-link"));

    await test.step("open the link and land signed in on the team", async () => {
      await page.goto(loginLink);
      await expect(welcomeHeading(page, team)).toBeVisible();
      await expect(page, "the link should sign in to the account's team").toHaveURL(
        (url) => url.pathname === routes.teamHome(team.slug),
      );
    });

    await test.step("reopen the used link while signed out", async () => {
      await context.clearCookies();
      await page.goto(loginLink);

      await expect(loginHeading(page)).toBeVisible();
      await expect(page, "a used link should end on the login page").toHaveURL(/\/login$/);
      await expect(welcomeHeading(page, team), "a used link should not sign in").toHaveCount(0);
      await expect(
        page
          .getByRole("region", { name: /^Notifications/u })
          .getByRole("listitem")
          .first(),
        "the toast should say the login link no longer works instead of blaming Google",
      ).toContainText(/link/iu);
    });
  });
});

test.describe("Login by emailed link back to a page (guest)", () => {
  let subject: Subject;

  test.beforeEach(async ({ context }) => {
    await context.clearCookies();
    subject = await signUpSubject(subjectTag(), "LinkBack");
    await createSubjectTeam(subject, subject.tag);
    await removePassword(subject);
  });

  test.afterEach(async () => {
    await disposeSubjects([subject]);
  });

  test("a login link asked for on the way to a page lands on that page, and every link back to login keeps it", async ({
    apiRequest,
    context,
    page,
  }) => {
    await test.step("open account settings signed out, and ask for a login link", async () => {
      await page.goto(RETURN_PAGE);
      await expect(loginHeading(page)).toBeVisible();
      await page.getByRole("button", { name: "continue with email", exact: true }).click();
      const emailField = page.locator('input[name="email"]');
      await expect(emailField).toHaveValue("");
      await emailField.fill(subject.email);
      await page.getByRole("button", { name: "continue", exact: true }).click();
    });

    await test.step("the sent page keeps the page, and so does its link back to login", async () => {
      await expect(page.getByRole("heading", { name: "check your inbox" })).toBeVisible();
      await expect(page).toHaveURL(
        (url) =>
          url.pathname === routes.loginLinkSent && url.searchParams.get("next") === RETURN_PAGE,
      );
      await expect(page.getByRole("link", { name: "back to login", exact: true })).toHaveAttribute(
        "href",
        "/login?next=%2Faccount%3Ftab%3Done",
      );
    });

    const loginLink = await test.step("the outbox holds the login link", () =>
      latestEmailLink(apiRequest, subject.email, "magic-link"));

    await test.step("open the link and land signed in on the page", async () => {
      await page.goto(loginLink);
      await expect(page.getByRole("heading", { name: "Account settings" })).toBeVisible();
      await expect(page).toHaveURL((url) => `${url.pathname}${url.search}` === RETURN_PAGE);
    });

    await test.step("reopen the used link signed out, and the login page still keeps the page", async () => {
      await context.clearCookies();
      await page.goto(loginLink);

      await expect(loginHeading(page)).toBeVisible();
      await expect(page).toHaveURL(
        (url) =>
          url.pathname === routes.login &&
          url.searchParams.get("next") === RETURN_PAGE &&
          !url.searchParams.has("error"),
      );
    });
  });
});

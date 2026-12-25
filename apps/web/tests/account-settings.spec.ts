import { accountQueryParams, httpStatus, routes, time } from "@huglead/shared/constants";
import { LastOrganizationResponseSchema } from "@huglead/shared/dtos";
import type { Locator, Page } from "@playwright/test";
import { apiBaseUrl, expect, test, webOrigin } from "./fixtures";
import {
  cdnAvatarsPrefix,
  clearAvatar,
  dropPasswordViaApi,
  hostedAvatarUrl,
  linkGoogleAccountViaApi,
  setAvatarImage,
  setDisplayName,
  UPDATE_USER_PATH,
} from "./support/account";
import { PNG_1X1, stubR2Storage } from "./support/attachments";
import { AUTOSAVE_SAVED, autosaveStatus, expectAutosaved } from "./support/autosave";
import { seedConsentCookie } from "./support/consent";
import { emailsSentTo, latestEmailLink } from "./support/mail-outbox";
import { recordRequests } from "./support/page-data";
import {
  chooseRowMenuItem,
  expectRowMenuItems,
  expectStatus,
  rowActionsButton,
} from "./support/row-menu";
import { cacheSession, lapseSessionCache } from "./support/session-cache";
import { openAccountSettingsFromMenu } from "./support/sidebar";
import {
  createSubjectOrganization,
  disposeSubjects,
  openSubjectPage,
  sessionEmailViaApi,
  sessionImageViaApi,
  signInStatusViaApi,
  signUpSubject,
  subjectTag,
  submitLoginForm,
  type Subject,
} from "./support/subject";

const NEW_PASSWORD = "changed-in-settings-12345";
const SIGNED_OUT = { cookies: [], origins: [] };
const INVALID_EMAIL_LINK =
  "This email link isn't valid or was already used. Start the email change again in account settings.";
const BACKDROP_POINT = { x: 5, y: 5 };
const AVATAR_PRESIGN_PATH = "/api/users/avatar/presign";
const AVATAR_TYPE_REFUSED = "Use a PNG, JPG, or WEBP image";
interface InvalidDisplayName {
  error: string;
  name: string;
  what: string;
}

const INVALID_DISPLAY_NAMES: readonly InvalidDisplayName[] = [
  { error: "Name is required", name: "", what: "an empty name" },
  {
    error: "Cannot contain links",
    name: "Get free credits at www.evil.com",
    what: "a name with a link",
  },
  { error: "Cannot contain links", name: "ｗｗｗ．evil．com", what: "a full-width link" },
  { error: "Cannot contain < or > characters", name: "<b>Nova</b>", what: "angle brackets" },
];
const ACCOUNT_SECTION_TITLES: ReadonlyArray<string> = [
  "Identity",
  "Email address",
  "Password",
  "Connected accounts",
];

function approvalPageHeading(page: Page): Locator {
  return page.getByRole("heading", { name: "Approve email change", exact: true });
}

function approvedHeading(page: Page): Locator {
  return page.getByRole("heading", { name: "Change approved", exact: true });
}

function approvalFailedHeading(page: Page): Locator {
  return page.getByRole("heading", { name: "Couldn't approve the change", exact: true });
}

function approveButton(page: Page): Locator {
  return page.getByRole("button", { name: "Approve change", exact: true });
}

async function requestEmailChangeViaApi(subject: Subject, newEmail: string): Promise<void> {
  const res = await subject.apiRequest.post("/api/auth/change-email", { data: { newEmail } });
  expect(res.ok(), `asking to change the email failed: ${await res.text()}`).toBe(true);
}

function accountSection(page: Page, title: string): Locator {
  return page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: title, exact: true }) });
}

function emailSection(page: Page): Locator {
  return accountSection(page, "Email address");
}

function googleRow(page: Page): Locator {
  return accountSection(page, "Connected accounts")
    .getByRole("listitem")
    .filter({ has: page.getByText("Google", { exact: true }) });
}

function googleStatus(row: Locator): Locator {
  return row.getByText(/connected/iu);
}

function changeEmailDialog(page: Page): Locator {
  return page.getByRole("dialog", { name: "Change email" });
}

async function openChangeEmailDialog(page: Page): Promise<Locator> {
  await emailSection(page).getByRole("button", { name: "Change email", exact: true }).click();

  const dialog = changeEmailDialog(page);
  await expect(
    dialog.getByLabel("New email address"),
    "the new email field should start empty",
  ).toHaveValue("");
  return dialog;
}

async function requestEmailChange(
  page: Page,
  currentEmail: string,
  newEmail: string,
): Promise<void> {
  const dialog = await openChangeEmailDialog(page);
  await dialog.getByLabel("New email address").fill(newEmail);
  await dialog.getByRole("button", { name: "Send approval link", exact: true }).click();

  await expect(dialog.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
  await expect(dialog.getByText(currentEmail, { exact: true })).toBeVisible();
  await expect(dialog.getByText(newEmail, { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await expect(dialog).toBeHidden();
}

async function runTasksQueuedSoFar(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
}

async function fillPasswordForm(page: Page, current: string, next: string): Promise<void> {
  await page.getByLabel("Current password").fill(current);
  await page.getByLabel("New password", { exact: true }).fill(next);
  await page.getByLabel("Confirm new password").fill(next);
}

test.describe("Account settings page (authenticated)", () => {
  test.beforeEach(async ({ apiRequest, testUser }) => {
    await setDisplayName(apiRequest, testUser.name);
  });

  test("Settings in the user menu opens one Account page with the identity, email, password and connected accounts sections and no section tabs", async ({
    apiRequest,
    page,
    testUser,
  }) => {
    const last = await apiRequest.get("/api/organizations/last");
    const slug =
      LastOrganizationResponseSchema.parse(await last.json()).data.organization?.slug ?? "";

    await test.step("open Settings from the user menu", async () => {
      await page.goto(routes.organizationHome(slug));
      await expect(
        page.getByRole("link", { name: "Connect your assistant", exact: true }),
      ).toHaveAttribute("href", routes.organizationConnect(slug));

      await openAccountSettingsFromMenu(page, testUser.email);

      await expect(page).toHaveURL((url) => url.pathname === routes.account);
    });

    await test.step("find every section on the page, with no section tabs", async () => {
      await expect(
        page.getByRole("heading", { level: 1, name: "Account settings", exact: true }),
      ).toBeVisible();

      for (const title of ACCOUNT_SECTION_TITLES) {
        await expect(
          page.getByRole("main").getByRole("heading", { name: title, exact: true }),
        ).toBeVisible();
      }

      await expect(page.getByRole("main").getByRole("navigation")).toHaveCount(0);
      await expect(page.getByRole("main").getByRole("tablist")).toHaveCount(0);
    });
  });

  test("a new display name saves a second after typing stops and on leaving the field, says Saved beside its label with no Save button, and survives a reload", async ({
    apiRequest,
    page,
    testUser,
  }) => {
    const identity = accountSection(page, "Identity");
    const nameInput = identity.getByLabel("Display name", { exact: true });
    const pausedName = `Dr. ${testUser.name} & Co`;
    const blurredName = `${testUser.name} (blurred)`;

    try {
      await test.step("the field starts with the current name and no Save button", async () => {
        await page.clock.install();
        await page.goto(routes.account);
        await expect(nameInput).toHaveValue(testUser.name);
        await expect(identity.getByRole("button", { name: "Save", exact: true })).toHaveCount(0);
      });

      await test.step("type a name with dots and punctuation and stop typing", async () => {
        await nameInput.fill(pausedName);
        await expectAutosaved(identity);
        await expect(nameInput, "a save on pause should leave the field focused").toBeFocused();
      });

      await test.step("type another name and leave the field before the pause save is due", async () => {
        const now = await page.evaluate(() => Date.now());
        await page.clock.pauseAt(now + time.HALF_SECOND);
        await nameInput.fill(blurredName);
        await expect(
          autosaveStatus(identity),
          "a new edit should drop the earlier Saved",
        ).not.toHaveText(AUTOSAVE_SAVED);
        await nameInput.press("Tab");
        await expect(nameInput).not.toBeFocused();
        await expectAutosaved(identity);
        await page.clock.resume();
      });

      await test.step("the last name is still there after a reload", async () => {
        await page.reload();
        await expect(nameInput, "the new name should persist").toHaveValue(blurredName);
      });
    } finally {
      await setDisplayName(apiRequest, testUser.name);
    }
  });

  test("an empty, linked or angle-bracket display name shows its error under the field, is never sent, and a reload shows the old name", async ({
    page,
    testUser,
  }) => {
    const identity = accountSection(page, "Identity");
    const nameInput = identity.getByLabel("Display name", { exact: true });
    const nameUpdates = recordRequests(
      page,
      (request) =>
        request.method() === "POST" && new URL(request.url()).pathname === UPDATE_USER_PATH,
    );

    await test.step("open account settings", async () => {
      await page.goto(routes.account);
      await expect(nameInput).toHaveValue(testUser.name);
    });

    for (const invalid of INVALID_DISPLAY_NAMES) {
      await test.step(`enter ${invalid.what}, press Enter and leave the field`, async () => {
        await nameInput.fill(invalid.name);
        await expect(identity.getByText(invalid.error, { exact: true })).toBeVisible();

        await nameInput.press("Enter");
        await nameInput.press("Tab");
        await expect(nameInput).not.toBeFocused();
        await expect(identity.getByText(invalid.error, { exact: true })).toBeVisible();
        await expect(autosaveStatus(identity), "an invalid name shows no save status").toHaveText(
          "",
        );
      });
    }

    await test.step("reload, which shows the old name", async () => {
      await page.reload();
      await expect(nameInput).toHaveValue(testUser.name);
      expect(nameUpdates, "an invalid name should never be sent").toEqual([]);
    });
  });

  test("removing the avatar shows the initials tile at once, though the session read before it was cached", async ({
    apiRequest,
    page,
  }) => {
    try {
      await setAvatarImage(page.request, hostedAvatarUrl);

      await page.goto(routes.account);
      const remove = page.getByRole("button", { name: "Remove", exact: true });
      await expect(remove).toBeVisible();

      await remove.click();

      await expect(page.getByText("Avatar removed", { exact: true })).toBeVisible();
      await expect(remove).toBeHidden();
      await expect(page.getByRole("button", { name: "Upload", exact: true })).toBeVisible();
    } finally {
      await clearAvatar(apiRequest);
    }
  });

  test("an avatar file that isn't a PNG, JPG or WEBP is refused with a toast and never uploaded", async ({
    page,
  }) => {
    const upload = page.getByRole("button", { name: "Upload", exact: true });
    const presigns = recordRequests(
      page,
      (request) => new URL(request.url()).pathname === AVATAR_PRESIGN_PATH,
    );

    await test.step("open account settings", async () => {
      await page.goto(routes.account);
      await expect(upload).toBeEnabled();
    });

    await test.step("pick a GIF as the new avatar", async () => {
      const chooser = page.waitForEvent("filechooser");
      await upload.click();
      await (
        await chooser
      ).setFiles({
        buffer: Buffer.from("GIF89a"),
        mimeType: "image/gif",
        name: "avatar.gif",
      });
    });

    await test.step("the file is refused and nothing uploads", async () => {
      await expect(page.getByText(AVATAR_TYPE_REFUSED, { exact: true })).toBeVisible();
      await expect(upload).toBeEnabled();
      expect(presigns, "a refused file should never be sent").toHaveLength(0);
    });
  });

  test("an uploaded PNG becomes the avatar: Remove appears and the session image is served from the CDN's avatars path", async ({
    apiRequest,
    page,
  }) => {
    const upload = page.getByRole("button", { name: "Upload", exact: true });
    const remove = page.getByRole("button", { name: "Remove", exact: true });

    try {
      await clearAvatar(apiRequest);
      await stubR2Storage(page);

      await test.step("open account settings with no avatar", async () => {
        await page.goto(routes.account);
        await expect(upload).toBeEnabled();
        await expect(remove, "there is no avatar to remove yet").toHaveCount(0);
      });

      await test.step("pick a PNG as the new avatar", async () => {
        const chooser = page.waitForEvent("filechooser");
        await upload.click();
        await (
          await chooser
        ).setFiles({ buffer: PNG_1X1, mimeType: "image/png", name: "avatar.png" });
      });

      await test.step("the avatar is saved and can be removed", async () => {
        await expect(remove, "a saved avatar offers Remove").toBeVisible();

        const image = await sessionImageViaApi(apiRequest);
        expect(
          image?.startsWith(cdnAvatarsPrefix),
          `the session image ${String(image)} should be under ${cdnAvatarsPrefix}`,
        ).toBe(true);
      });
    } finally {
      await clearAvatar(apiRequest);
    }
  });
});

test.describe("Account settings — email section (authenticated)", () => {
  test("the Change email dialog refuses an invalid address and the current one, and Close, Cancel or a backdrop click close it", async ({
    page,
    testUser,
  }) => {
    const dialog = changeEmailDialog(page);
    const newEmailField = dialog.getByLabel("New email address");
    const submit = dialog.getByRole("button", { name: "Send approval link", exact: true });

    await test.step("open the dialog", async () => {
      await page.goto(routes.account);
      await openChangeEmailDialog(page);
    });

    await test.step("an invalid address cannot be sent", async () => {
      await newEmailField.fill("valid@example.com");
      await expect(submit).toBeEnabled();
      await newEmailField.fill("not-an-email");
      await expect(submit, "a malformed address cannot be sent").toBeDisabled();
    });

    await test.step("the current address is refused inline", async () => {
      await newEmailField.fill(testUser.email);
      await submit.click();
      await expect(dialog.getByText("That's already your email", { exact: true })).toBeVisible();
      await expect(dialog.getByRole("heading", { name: "Check your inbox" })).toHaveCount(0);
    });

    await test.step("Cancel closes the dialog", async () => {
      await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(dialog).toBeHidden();
    });

    await test.step("reopen it and use the close button", async () => {
      await openChangeEmailDialog(page);
      await dialog.getByRole("button", { name: "Close", exact: true }).click();
      await expect(dialog).toBeHidden();
    });

    await test.step("reopen it and click the backdrop", async () => {
      await openChangeEmailDialog(page);
      await page.mouse.click(BACKDROP_POINT.x, BACKDROP_POINT.y);
      await expect(dialog).toBeHidden();
    });
  });

  test("an approval link that fails says why on the approval page, is not reported as approved and leads to account settings", async ({
    page,
  }) => {
    await test.step("approve from a link whose token is not valid", async () => {
      await page.goto(`${routes.accountApproveEmail}?token=not-a-token`);
      await approveButton(page).click();
    });

    await test.step("the page says why and does not report an approval", async () => {
      await expect(approvalFailedHeading(page)).toBeVisible();
      await expect(page.getByText(INVALID_EMAIL_LINK, { exact: true })).toBeVisible();
      await expect(page, "a failed approval should stay on the approval page").toHaveURL(
        (url) => url.pathname === routes.accountApproveEmail,
      );
      await runTasksQueuedSoFar(page);
      expect(
        await approvedHeading(page).count(),
        "a failed approval should not be reported as approved",
      ).toBe(0);
    });

    await test.step("go to account settings to start again", async () => {
      await page.getByRole("link", { name: "Go to account settings", exact: true }).click();
      await expect(page).toHaveURL((url) => url.pathname === routes.account);
    });
  });

  test("a new-address link that fails says why on account settings and is not reported as an email update", async ({
    page,
  }) => {
    const changedReturn = `${webOrigin}${routes.account}?${accountQueryParams.EMAIL_CHANGED}=${accountQueryParams.EMAIL_CHANGED_VALUE}`;

    await page.goto(
      `${apiBaseUrl}/api/auth/verify-email?token=not-a-token&callbackURL=${encodeURIComponent(changedReturn)}`,
    );

    await expect(page.getByText(INVALID_EMAIL_LINK, { exact: true })).toBeVisible();
    await expect(page, "the link's return markers should be handled and cleared").toHaveURL(
      (url) => url.pathname === routes.account && url.search === "",
    );
    await runTasksQueuedSoFar(page);
    expect(
      await page.getByText("Email updated", { exact: true }).count(),
      "a failed link should not be reported as an email update",
    ).toBe(0);
  });
});

test.describe("Account settings — changing email (new account)", () => {
  let subject: Subject;

  test.beforeEach(async () => {
    subject = await signUpSubject(subjectTag(), "Email");
    await createSubjectOrganization(subject, subject.tag);
  });

  test.afterEach(async () => {
    await disposeSubjects([subject]);
  });

  test("a new email approved from the current inbox and confirmed from the new one becomes the account's email, signs in and is reported to the old address", async ({
    apiRequest,
    browser,
  }) => {
    const newEmail = `e2e-changed-${subject.tag}@example.com`;
    const { context, page } = await openSubjectPage(browser, subject);

    try {
      await test.step("ask for the change in account settings", async () => {
        await page.goto(routes.account);
        await expect(emailSection(page).getByText(subject.email, { exact: true })).toBeVisible();
        await requestEmailChange(page, subject.email, newEmail);
      });

      await test.step("open the approval page linked from the current inbox", async () => {
        await page.goto(
          await latestEmailLink(apiRequest, subject.email, "change-email-confirmation"),
        );
        await expect(approvalPageHeading(page)).toBeVisible();
        await expect(
          page.getByText(newEmail, { exact: true }),
          "the page should name the requested address",
        ).toBeVisible();
        expect(
          await emailsSentTo(apiRequest, newEmail),
          "opening the page should approve nothing, so nothing reaches the new address yet",
        ).toEqual([]);
      });

      await test.step("approve the change on the page", async () => {
        await approveButton(page).click();
        await expect(approvedHeading(page)).toBeVisible();
      });

      await test.step("open the verification link the approval sent to the new address", async () => {
        const verifyLink = await latestEmailLink(apiRequest, newEmail, "change-email-verification");
        await page.goto(verifyLink);
        await expect(page.getByText("Email updated", { exact: true })).toBeVisible();
        await expect(
          emailSection(page).getByText(newEmail, { exact: true }),
          "account settings should show the new email",
        ).toBeVisible();
        await expectStatus(emailSection(page), "Verified");
      });

      await test.step("the new email signs in and the old one no longer does", async () => {
        expect(await signInStatusViaApi(newEmail, subject.password)).toBe(httpStatus.OK);
        expect(
          await signInStatusViaApi(subject.email, subject.password),
          "the old email should no longer sign in",
        ).toBe(httpStatus.UNAUTHORIZED);
      });

      await test.step("the old address is told its email was changed", async () => {
        await expect
          .poll(
            async () =>
              (await emailsSentTo(apiRequest, subject.email)).some(
                (email) => email.kind === "email-changed",
              ),
            { message: "the old address should get the email-changed notice" },
          )
          .toBe(true);
      });
    } finally {
      await context.close();
    }
  });

  test("a signed-out owner approves on the emailed page without logging in, and the email stays unchanged until the new address confirms", async ({
    apiRequest,
    browser,
  }) => {
    const newEmail = `e2e-signed-out-${subject.tag}@example.com`;
    await requestEmailChangeViaApi(subject, newEmail);
    const approveLink = await latestEmailLink(
      apiRequest,
      subject.email,
      "change-email-confirmation",
    );
    const context = await browser.newContext({ baseURL: webOrigin, storageState: SIGNED_OUT });

    try {
      await seedConsentCookie(context);
      const page = await context.newPage();

      await test.step("the emailed link opens the approval page, not the login page", async () => {
        await page.goto(approveLink);
        await expect(approvalPageHeading(page)).toBeVisible();
        await expect(page).toHaveURL((url) => url.pathname === routes.accountApproveEmail);
      });

      await test.step("approve the change on the page", async () => {
        await approveButton(page).click();
        await expect(approvedHeading(page)).toBeVisible();
        await expect(page, "a signed-out approver should stay on the approval page").toHaveURL(
          (url) => url.pathname === routes.accountApproveEmail,
        );
      });

      await test.step("the new address gets its link and the old email still signs in", async () => {
        await latestEmailLink(apiRequest, newEmail, "change-email-verification");
        expect(
          await sessionEmailViaApi(subject.apiRequest),
          "the email changes only after the new address confirms",
        ).toBe(subject.email);
      });
    } finally {
      await context.close();
    }
  });

  test("the new address's link opened signed out changes the email and sends the owner through log in back to account settings, which reports the update", async ({
    apiRequest,
    browser,
  }) => {
    const newEmail = `e2e-confirmed-signed-out-${subject.tag}@example.com`;
    const changedReturn = `${routes.account}?${accountQueryParams.EMAIL_CHANGED}=${accountQueryParams.EMAIL_CHANGED_VALUE}`;
    await requestEmailChangeViaApi(subject, newEmail);
    const context = await browser.newContext({ baseURL: webOrigin, storageState: SIGNED_OUT });

    try {
      await seedConsentCookie(context);
      const page = await context.newPage();

      await test.step("approve the change from the current inbox", async () => {
        await page.goto(
          await latestEmailLink(apiRequest, subject.email, "change-email-confirmation"),
        );
        await approveButton(page).click();
        await expect(approvedHeading(page)).toBeVisible();
      });

      await test.step("open the new address's link while signed out", async () => {
        await page.goto(await latestEmailLink(apiRequest, newEmail, "change-email-verification"));
        await expect(
          page.getByRole("heading", { name: "Log in to your Huglead account" }),
        ).toBeVisible();
        await expect(
          page,
          "the login page should name the changed-email page to come back to",
        ).toHaveURL(
          (url) => url.pathname === routes.login && url.searchParams.get("next") === changedReturn,
        );
      });

      await test.step("log in with the new email, and land on account settings reporting the update", async () => {
        await submitLoginForm(page, newEmail, subject.password);
        await expect(page.getByText("Email updated", { exact: true })).toBeVisible();
        await expect(
          emailSection(page).getByText(newEmail, { exact: true }),
          "account settings should show the new email",
        ).toBeVisible();
        await expect(page).toHaveURL((url) => url.pathname === routes.account);
      });
    } finally {
      await context.close();
    }
  });

  test("a link scanner that fetches the emailed approval link, renders the page and follows its links approves nothing", async ({
    apiRequest,
    browser,
    guestRequest,
  }) => {
    const newEmail = `e2e-scanned-${subject.tag}@example.com`;
    await requestEmailChangeViaApi(subject, newEmail);
    const approveLink = await latestEmailLink(
      apiRequest,
      subject.email,
      "change-email-confirmation",
    );
    const context = await browser.newContext({ baseURL: webOrigin, storageState: SIGNED_OUT });

    try {
      await test.step("the mail gateway fetches the emailed link", async () => {
        await guestRequest.get(approveLink);
      });

      await test.step("the gateway renders the page and follows every link on it", async () => {
        const page = await context.newPage();
        await page.goto(approveLink);
        await expect(approveButton(page)).toBeVisible();
        const hrefs = await page
          .getByRole("link")
          .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
        await Promise.all(hrefs.map((href) => guestRequest.get(new URL(href, approveLink).href)));
      });

      await test.step("the gateway fetches whatever reached the new inbox", async () => {
        const links = (await emailsSentTo(apiRequest, newEmail)).flatMap((email) =>
          email.url === null ? [] : [email.url],
        );
        await Promise.all(links.map((link) => guestRequest.get(link)));
      });

      await test.step("the email is unchanged and nothing reached the new address", async () => {
        expect(
          await sessionEmailViaApi(subject.apiRequest),
          "a scanner should not move the account",
        ).toBe(subject.email);
        expect(
          await emailsSentTo(apiRequest, newEmail),
          "a scanner should not approve the change",
        ).toEqual([]);
      });
    } finally {
      await context.close();
    }
  });
});

test.describe("Account settings — password section (authenticated)", () => {
  test("Update password waits for all three fields, and a short or mismatched new password disables it again", async ({
    page,
  }) => {
    const updateButton = page.getByRole("button", { name: "Update password", exact: true });

    await page.goto(routes.account);
    await expect(updateButton, "an empty form cannot be sent").toBeDisabled();

    await fillPasswordForm(page, "current-password-123", "newpassword123");
    await expect(updateButton).toBeEnabled();

    await page.getByLabel("New password", { exact: true }).fill("short");
    await page.getByLabel("Confirm new password").fill("short");
    await expect(updateButton, "a new password under 8 characters is refused").toBeDisabled();

    await page.getByLabel("New password", { exact: true }).fill("newpassword123");
    await page.getByLabel("Confirm new password").fill("different123");
    await expect(updateButton, "a mismatched confirmation is refused").toBeDisabled();
  });
});

test.describe("Account settings — changing password (new account)", () => {
  let subject: Subject;

  test.beforeEach(async () => {
    subject = await signUpSubject(subjectTag(), "Password");
    await createSubjectOrganization(subject, subject.tag);
  });

  test.afterEach(async () => {
    await disposeSubjects([subject]);
  });

  test("a wrong current password is refused and changes nothing; the right one replaces the password and signs out only the other device", async ({
    browser,
  }) => {
    const { context, page } = await openSubjectPage(browser, subject);
    const updateButton = page.getByRole("button", { name: "Update password", exact: true });

    try {
      await test.step("a wrong current password shows its error", async () => {
        await page.goto(routes.account);
        await fillPasswordForm(page, "definitely-wrong-password", NEW_PASSWORD);
        await updateButton.click();
        await expect(page.getByText("Invalid password", { exact: true })).toBeVisible();
        await expect(page.getByText("Password updated", { exact: true })).toHaveCount(0);
      });

      await test.step("the refused change left the old password in place", async () => {
        expect(
          await signInStatusViaApi(subject.email, subject.password),
          "the old password should still sign in",
        ).toBe(httpStatus.OK);
        expect(
          await signInStatusViaApi(subject.email, NEW_PASSWORD),
          "the refused new password should not sign in",
        ).toBe(httpStatus.UNAUTHORIZED);
      });

      await test.step("the refused change left the other device signed in", async () => {
        expect(await sessionEmailViaApi(subject.apiRequest)).toBe(subject.email);
      });

      await test.step("the right current password updates it", async () => {
        await page.getByLabel("Current password").fill(subject.password);
        await updateButton.click();
        await expect(page.getByText("Password updated", { exact: true })).toBeVisible();
        await expect(page.getByLabel("Current password"), "the form clears").toHaveValue("");
      });

      await test.step("the other device is signed out", async () => {
        expect(await sessionEmailViaApi(subject.apiRequest)).toBeNull();
      });

      await test.step("a reload finds this browser still signed in", async () => {
        await lapseSessionCache(context);
        await page.reload();
        await expect(page.getByRole("button", { name: new RegExp(subject.email) })).toBeVisible();
        await expect(page).toHaveURL((url) => url.pathname === routes.account);
      });

      await test.step("the new password signs in and the old one no longer does", async () => {
        expect(await signInStatusViaApi(subject.email, NEW_PASSWORD)).toBe(httpStatus.OK);
        expect(
          await signInStatusViaApi(subject.email, subject.password),
          "the replaced password should be refused",
        ).toBe(httpStatus.UNAUTHORIZED);
      });
    } finally {
      await context.close();
    }
  });
});

test.describe("Account settings — sign out", () => {
  test.use({ signsOut: true });

  test("signs out from the settings page account dropdown to a plain login page, and a device that held a cached session is sent to log in and back to account settings", async ({
    context,
    page,
    testUser,
  }) => {
    await test.step("log out from the account dropdown", async () => {
      await page.goto(routes.account);
      await expect(page.getByRole("heading", { name: "Account settings" })).toBeVisible();
      await cacheSession(context);

      await page.getByRole("button", { name: new RegExp(testUser.email) }).click();
      await page.getByRole("button", { name: "Log out" }).click();

      await expect(page, "logging out should open the login page").toHaveURL(/\/login$/);
    });

    await test.step("open account settings again", async () => {
      await page.goto(routes.account);
      await expect(page, "the login page should name account settings to come back to").toHaveURL(
        (url) => url.pathname === routes.login && url.searchParams.get("next") === routes.account,
      );
    });

    await test.step("log in, and land back on account settings", async () => {
      await submitLoginForm(page, testUser.email, testUser.password);
      await expect(page.getByRole("heading", { name: "Account settings" })).toBeVisible();
      await expect(page).toHaveURL((url) => url.pathname === routes.account);
    });
  });
});

test.describe("Account settings — session ended elsewhere (new account)", () => {
  let subject: Subject;

  test.beforeEach(async () => {
    subject = await signUpSubject(subjectTag(), "Ended");
    await createSubjectOrganization(subject, subject.tag);
  });

  test.afterEach(async () => {
    await disposeSubjects([subject]);
  });

  test("a session revoked while account settings is open sends the owner to log in and back to the same page", async ({
    browser,
  }) => {
    const returnPage = `${routes.account}?tab=security`;
    const { context, page } = await openSubjectPage(browser, subject);

    try {
      await test.step("open account settings", async () => {
        await page.goto(returnPage);
        await expect(page.getByRole("heading", { name: "Account settings" })).toBeVisible();
      });

      await test.step("the session is signed out from another device", async () => {
        const signedOut = await subject.apiRequest.post("/api/auth/sign-out");
        expect(signedOut.ok(), `signing out failed: ${await signedOut.text()}`).toBe(true);
        await lapseSessionCache(context);
      });

      await test.step("come back to the tab", async () => {
        await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
        await expect(page, "the login page should name the page to come back to").toHaveURL(
          (url) => url.pathname === routes.login && url.searchParams.get("next") === returnPage,
        );
      });

      await test.step("log in, and land back on the same page", async () => {
        await submitLoginForm(page, subject.email, subject.password);
        await expect(page.getByRole("heading", { name: "Account settings" })).toBeVisible();
        await expect(page).toHaveURL((url) => `${url.pathname}${url.search}` === returnPage);
      });
    } finally {
      await context.close();
    }
  });
});

test.describe("Account settings — connected accounts (authenticated)", () => {
  test("an unlinked Google is one row with no status, and its Connect button offers a retry when its request is dropped, then initiates the Google OAuth link redirect", async ({
    page,
  }) => {
    await page.route(/accounts\.google\.com/, (route) => route.abort());
    await page.goto(routes.account);

    const google = googleRow(page);
    const connect = google.getByRole("button", { name: "Connect Google", exact: true });
    await expect(connect).toBeEnabled();
    await expect(google, "Google should be one row of the list").toHaveCount(1);
    await expect(googleStatus(google), "an unlinked Google shows no status").toHaveCount(0);
    await expect(rowActionsButton(google), "an unlinked Google has no menu").toHaveCount(0);

    await page.route("**/api/auth/link-social", (route) => route.abort("connectionreset"), {
      times: 1,
    });
    await connect.click();
    await expect(
      page.getByText("Couldn't connect Google, try again.", { exact: true }),
    ).toBeVisible();
    await expect(connect, "a dropped request should give the button back").toBeEnabled();

    const googleRedirect = page.waitForRequest(/accounts\.google\.com/);
    await connect.click();

    const request = await googleRedirect;
    expect(request.url(), "Connect should send the browser to Google").toContain(
      "accounts.google.com",
    );
  });

  test("surfaces a toast when a Google account is already linked elsewhere", async ({ page }) => {
    await page.goto(`${routes.account}?error=account_already_linked_to_different_user`);

    await expect(
      page.getByText("This Google account is already connected to another user."),
    ).toBeVisible();
    await expect(page, "the error param should be cleared").toHaveURL(/\/account$/);
  });
});

test.describe("Account settings — Google-linked account (new account)", () => {
  let subject: Subject;

  test.beforeEach(async () => {
    subject = await signUpSubject(subjectTag(), "Google");
    await createSubjectOrganization(subject, subject.tag);
    await linkGoogleAccountViaApi(subject.apiRequest);
  });

  test.afterEach(async () => {
    await disposeSubjects([subject]);
  });

  test("an account with only Google sets a password, the section turns into the change form, and the new password signs in", async ({
    browser,
  }) => {
    await dropPasswordViaApi(subject.apiRequest);
    const { context, page } = await openSubjectPage(browser, subject);
    const setSection = accountSection(page, "Set password");
    const newPassword = setSection.getByLabel("New password", { exact: true });
    const setButton = setSection.getByRole("button", { name: "Set password", exact: true });

    try {
      await test.step("open account settings, which offers Set password", async () => {
        await page.goto(routes.account);
        await expect(newPassword, "the new password field should start empty").toHaveValue("");
        await expect(setButton, "Set password needs both fields").toBeDisabled();
        await expect(
          setSection.getByLabel("Current password"),
          "an account with no password has no current one to enter",
        ).toHaveCount(0);
      });

      await test.step("set a password", async () => {
        await newPassword.fill(NEW_PASSWORD);
        await setSection.getByLabel("Confirm new password").fill(NEW_PASSWORD);
        await setButton.click();
        await expect(page.getByText("Password set", { exact: true })).toBeVisible();
      });

      await test.step("the section turns into the change password form", async () => {
        const passwordSection = accountSection(page, "Password");
        await expect(passwordSection.getByLabel("Current password")).toHaveValue("");
        await expect(
          passwordSection.getByRole("button", { name: "Update password", exact: true }),
        ).toBeVisible();
        await expect(setSection, "Set password is gone once a password exists").toHaveCount(0);
      });

      await test.step("the new password signs in", async () => {
        expect(await signInStatusViaApi(subject.email, NEW_PASSWORD)).toBe(httpStatus.OK);
      });
    } finally {
      await context.close();
    }
  });

  test("Disconnect in Google's menu unlinks it, the row offers Connect instead, and it still does after a reload", async ({
    browser,
  }) => {
    const { context, page } = await openSubjectPage(browser, subject);
    const google = googleRow(page);
    const menu = rowActionsButton(google, "Google");
    const connect = google.getByRole("button", { name: "Connect Google", exact: true });

    try {
      await test.step("open account settings with Google connected", async () => {
        await page.goto(routes.account);
        await expect(menu).toBeEnabled();
        await expect(connect).toHaveCount(0);
        await expectStatus(google, "Connected");
        await expectRowMenuItems(google, "Google", ["Disconnect"]);
      });

      await test.step("disconnect Google from its menu", async () => {
        await chooseRowMenuItem(google, "Google", "Disconnect");
        await expect(page.getByText("Google disconnected", { exact: true })).toBeVisible();
        await expect(connect, "the row should offer Connect once Google is gone").toBeEnabled();
        await expect(connect, "focus should move on from the menu that left").toBeFocused();
        await expect(menu).toHaveCount(0);
        await expect(googleStatus(google), "the status should leave with the link").toHaveCount(0);
      });

      await test.step("reload, and Google is still disconnected", async () => {
        await page.reload();
        await expect(connect, "Connect is enabled once the linked accounts load").toBeEnabled();
        await expect(menu, "the unlink should persist").toHaveCount(0);
        await expect(googleStatus(google)).toHaveCount(0);
      });
    } finally {
      await context.close();
    }
  });
});

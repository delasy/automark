import { httpStatus, routes, time } from "@huglead/shared/constants";
import {
  INVITE_RESEND_THROTTLE_MS,
  OrganizationInviteResponseSchema,
  type OrganizationResponse,
} from "@huglead/shared/dtos";
import type { APIRequestContext, BrowserContext, Page } from "@playwright/test";
import * as z from "zod";
import { expect, test, webOrigin } from "./fixtures";
import { addColleague, removeColleague, type Colleague } from "./support/colleague";
import { seedConsentCookie } from "./support/consent";
import { expectNotFoundPage } from "./support/not-found";
import {
  chooseRowMenuItem,
  closeRowMenu,
  expectRowMenuItems,
  openRowMenu,
  rowActionsButton,
  rowMenuItem,
} from "./support/row-menu";
import { dismissTooltip, expectTooltip } from "./support/tooltip";
import { uniqueSlug } from "./support/unique";

const SUBSCRIPTION_ACTION =
  /^(?:Subscribe|Update payment method|Keep subscription|Cancel subscription)$/u;
const RESEND_COOLDOWN_HINT = "Wait a minute before resending";

function inviteEmail(prefix: string): string {
  return `${uniqueSlug(prefix)}@example.com`;
}

async function createOrganization(
  apiRequest: APIRequestContext,
  name: string,
  slug: string,
): Promise<string> {
  const res = await apiRequest.post("/api/organizations", { data: { name, slug } });
  expect(res.status(), "the organization should be created").toBe(httpStatus.CREATED);
  const body = (await res.json()) as OrganizationResponse;
  return body.data.id;
}

async function deleteOrganization(
  apiRequest: APIRequestContext,
  organizationId: string,
): Promise<void> {
  const res = await apiRequest.delete(`/api/organizations/${organizationId}`);
  expect(res.status(), `deleting the organization failed: ${await res.text()}`).toBe(httpStatus.OK);
}

async function inviteViaApi(
  apiRequest: APIRequestContext,
  organizationId: string,
  email: string,
  role: "admin" | "member",
): Promise<string> {
  const res = await apiRequest.post(`/api/organizations/${organizationId}/invites`, {
    data: { email, role },
  });
  expect(res.status(), `inviting ${email} failed: ${await res.text()}`).toBe(httpStatus.CREATED);
  const body = OrganizationInviteResponseSchema.parse(await res.json());
  return body.data.id;
}

const RosterSchema = z.object({
  data: z.object({
    members: z.array(z.object({ role: z.string(), userId: z.string() })),
    invites: z.array(z.object({ email: z.string(), role: z.string() })),
  }),
});

type Roster = z.infer<typeof RosterSchema>["data"];

async function rosterViaApi(
  apiRequest: APIRequestContext,
  organizationId: string,
): Promise<Roster> {
  const res = await apiRequest.get(`/api/organizations/${organizationId}/members`);
  expect(res.status(), "the roster should be readable").toBe(httpStatus.OK);
  return RosterSchema.parse(await res.json()).data;
}

function invitedRow(page: Page, email: string) {
  return page.getByRole("listitem").filter({ hasText: email }).filter({ hasText: "invited by" });
}

function resendItem(page: Page, email: string) {
  return rowMenuItem(invitedRow(page, email), email, "Resend");
}

async function openInviteModal(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Invite member", exact: true }).click();
  await expect(page.getByRole("heading", { level: 4, name: "Invite member" })).toBeVisible();
}

async function pickRole(page: Page, mate: Colleague, role: "Admin" | "Member"): Promise<void> {
  const mateRow = page
    .getByRole("listitem")
    .filter({ hasText: mate.name })
    .filter({ hasNotText: "(you)" });
  await mateRow.getByRole("combobox", { name: `Role for ${mate.name}`, exact: true }).click();
  await page.getByRole("option", { name: role, exact: true }).click();
  await expect(
    page.getByText(`${mate.name} is now ${role === "Admin" ? "an Admin" : "a Member"}`, {
      exact: true,
    }),
    `the owner should be told the colleague is now ${role}`,
  ).toBeVisible();
}

test.describe("Organization members page (authenticated, owner)", () => {
  test("validates the invite email and sends an Admin invite, picked in the dialog, that lands on the roster", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tm-invite");
    const organizationId = await createOrganization(apiRequest, "Invite Flow Organization", slug);
    const email = inviteEmail("tm-invitee");
    const dialog = page.getByRole("dialog", { name: "Invite member" });
    const emailInput = page.getByLabel("Email");
    const roleSelect = dialog.getByRole("combobox", { name: "Role", exact: true });
    const sendButton = page.getByRole("button", { name: "Send invite" });

    try {
      await test.step("the owner opens the invite modal", async () => {
        await page.goto(routes.organizationMembers(slug));
        await openInviteModal(page);
        await expect(emailInput).toHaveValue("");
        await expect(roleSelect, "a new invite should default to Member").toHaveText("Member");
        await expect(sendButton, "an empty email should not be sendable").toBeDisabled();
      });

      await test.step("the owner types an invalid email", async () => {
        await emailInput.fill("not-an-email");
        await expect(sendButton, "an invalid email should not be sendable").toBeDisabled();
      });

      await test.step("the owner picks Admin from the dialog's Role dropdown", async () => {
        await roleSelect.click();
        await page.getByRole("option", { name: "Admin", exact: true }).click();
        await expect(roleSelect, "the picked role should show in the dialog").toHaveText("Admin");
      });

      await test.step("the owner sends an invite to a valid email", async () => {
        await emailInput.fill(email);
        await expect(sendButton).toBeEnabled();
        await sendButton.click();
        await expect(page.getByText(`Invite sent to ${email}`, { exact: true })).toBeVisible();
      });

      await expect(
        invitedRow(page, email).getByText(/^Invited by /u),
        "the pending invite should join the roster",
      ).toBeVisible();
      await expect(
        invitedRow(page, email).getByText("Admin", { exact: true }),
        "the pending invite should carry the role picked in the dialog",
      ).toBeVisible();
      await expect(invitedRow(page, email).getByText("Expired", { exact: true })).toHaveCount(0);
      const roster = await rosterViaApi(apiRequest, organizationId);
      expect(
        roster.invites.map((invite) => ({ email: invite.email, role: invite.role })),
        "the api should hold the sent invite with the picked role",
      ).toContainEqual({ email, role: "admin" });
    } finally {
      await deleteOrganization(apiRequest, organizationId);
    }
  });

  test("surfaces a validation error when inviting an email that already belongs to a member", async ({
    apiRequest,
    page,
    testUser,
  }) => {
    const slug = uniqueSlug("tm-dupe");
    const organizationId = await createOrganization(apiRequest, "Dupe Invite Organization", slug);
    const emailField = page.getByLabel("Email");

    try {
      await test.step("the owner invites their own email", async () => {
        await page.goto(routes.organizationMembers(slug));
        await openInviteModal(page);
        await emailField.fill(testUser.email);
        const sendButton = page.getByRole("button", { name: "Send invite" });
        await expect(sendButton).toBeEnabled();
        await sendButton.click();
      });

      await expect(emailField, "the email field should be marked invalid").toHaveAttribute(
        "aria-invalid",
        "true",
      );
      await expect(emailField).toHaveAccessibleDescription(
        "That email already belongs to an organization member",
      );
      await expect(
        page.getByRole("heading", { level: 4, name: "Invite member" }),
        "the modal should stay open",
      ).toBeVisible();
      await expect(page.locator("[data-sonner-toast]"), "no toast should be shown").toHaveCount(0);
      const roster = await rosterViaApi(apiRequest, organizationId);
      expect(roster.invites, "no invite should be created").toHaveLength(0);
    } finally {
      await deleteOrganization(apiRequest, organizationId);
    }
  });

  test("shows a pending invite with the role chip, a throttled Resend in its menu that explains itself on hover, and a working Revoke invite", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tm-pending");
    const organizationId = await createOrganization(
      apiRequest,
      "Pending Invite Organization",
      slug,
    );
    const email = inviteEmail("tm-pending");
    const row = invitedRow(page, email);
    const resend = resendItem(page, email);

    try {
      await inviteViaApi(apiRequest, organizationId, email, "admin");

      await test.step("the owner opens the roster with a fresh admin invite", async () => {
        await page.goto(routes.organizationMembers(slug));
        await expect(row.getByText("Admin", { exact: true })).toBeVisible();
        await expect(row.getByText(/^Invited by /u)).toBeVisible();
        await expect(row.getByText("Expired", { exact: true })).toHaveCount(0);
      });

      await test.step("the owner finds Resend and Revoke invite in the invite's menu", async () => {
        await expectRowMenuItems(row, email, ["Resend", "Revoke invite"]);
      });

      await test.step("the owner points at the throttled Resend", async () => {
        await openRowMenu(row, email);
        await expect(resend, "a just-sent invite should not be resendable yet").toBeDisabled();
        await resend.locator("..").hover();
        await expectTooltip(page, RESEND_COOLDOWN_HINT);
        await dismissTooltip(page);
        await closeRowMenu(row, email);
      });

      await test.step("the owner revokes the invite", async () => {
        await chooseRowMenuItem(row, email, "Revoke invite");
        await expect(
          page.getByRole("heading", { level: 4, name: "Revoke this invite" }),
        ).toBeVisible();
        await page
          .getByRole("dialog", { name: "Revoke this invite" })
          .getByRole("button", { name: "Revoke invite", exact: true })
          .click();
        await expect(page.getByText("Invite revoked", { exact: true })).toBeVisible();
      });

      await expect(row, "the revoked invite should leave the roster").toHaveCount(0);
      const roster = await rosterViaApi(apiRequest, organizationId);
      expect(
        roster.invites.map((invite) => invite.email),
        "the api should drop the revoked invite",
      ).not.toContain(email);
    } finally {
      await deleteOrganization(apiRequest, organizationId);
    }
  });

  test("an open roster re-enables Resend once the invite's one-minute cooldown passes", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tm-cooldown");
    const organizationId = await createOrganization(
      apiRequest,
      "Resend Cooldown Organization",
      slug,
    );
    const email = inviteEmail("tm-cooldown");
    const resend = resendItem(page, email);

    try {
      await page.clock.install();
      await inviteViaApi(apiRequest, organizationId, email, "member");

      await test.step("the owner opens the Members page and the fresh invite's menu", async () => {
        await page.goto(routes.organizationMembers(slug));
        await openRowMenu(invitedRow(page, email), email);
      });

      await test.step("the owner keeps the page open for half the minute", async () => {
        await page.clock.fastForward(time.THIRTY_SECONDS);
        await expect(resend, "Resend should stay off before the minute is up").toBeDisabled();
      });

      await test.step("the owner keeps the page open past the minute", async () => {
        await page.clock.fastForward(
          INVITE_RESEND_THROTTLE_MS - time.THIRTY_SECONDS + time.FIVE_SECONDS,
        );
        await expect(resend, "Resend should come back without a reload").toBeEnabled();
      });

      await test.step("the owner chooses Resend, and the keyboard stays on the invite's menu", async () => {
        const answered = page.waitForResponse(
          `**/api/organizations/${organizationId}/invites/*/resend`,
        );
        await resend.click();
        await answered;
        await expect(rowActionsButton(invitedRow(page, email), email)).toBeEnabled();
        await expect(rowActionsButton(invitedRow(page, email), email)).toBeFocused();
      });
    } finally {
      await deleteOrganization(apiRequest, organizationId);
    }
  });

  test("an owner promotes a colleague to Admin and back, and the colleague's own session follows", async ({
    apiRequest,
    browser,
    page,
    testUser,
  }) => {
    const slug = uniqueSlug("tm-role");
    const organizationId = await createOrganization(apiRequest, "Role Change Organization", slug);
    let mate: Colleague | undefined;
    let mateContext: BrowserContext | undefined;

    try {
      const colleague = await addColleague(apiRequest, organizationId);
      mate = colleague;
      mateContext = await browser.newContext({
        baseURL: webOrigin,
        storageState: await colleague.apiRequest.storageState(),
      });
      await seedConsentCookie(mateContext);
      const matePage = await mateContext.newPage();
      const mateInvite = matePage.getByRole("button", { name: "Invite member", exact: true });

      await test.step("the colleague opens the organization as a Member", async () => {
        await matePage.goto(routes.organizationMembers(slug));
        await expect(matePage.getByRole("heading", { name: "Members", exact: true })).toBeVisible();
        await expect(mateInvite, "a member should not be offered invites").toHaveCount(0);
        await expect(
          matePage
            .getByRole("listitem")
            .filter({ hasText: "(you)" })
            .getByRole("button", { name: "Leave organization", exact: true }),
        ).toBeVisible();
        await expect(
          rowActionsButton(matePage),
          "a member who can't manage should see no row menu",
        ).toHaveCount(0);
        await matePage.goto(routes.organizationBilling(slug));
        await expect(matePage, "a member should be sent from billing to settings").toHaveURL(
          new RegExp(`${routes.organizationSettings(slug)}$`, "u"),
        );
      });

      await test.step("the owner opens the roster", async () => {
        await page.goto(routes.organizationMembers(slug));
        const ownerRow = page.getByRole("listitem").filter({ hasText: testUser.email });
        await expect(ownerRow.getByText("Owner", { exact: true })).toBeVisible();
        await expect(ownerRow.getByText("(you)")).toBeVisible();
        await expect(
          ownerRow.getByRole("button", { name: "Leave organization" }),
          "an owner should not be able to leave",
        ).toHaveCount(0);
        await expect(rowActionsButton(ownerRow), "an owner should not be removable").toHaveCount(0);
        await expectRowMenuItems(page, colleague.name, ["Remove member"]);
      });

      await test.step("the owner makes the colleague an Admin", async () => {
        await pickRole(page, colleague, "Admin");
      });

      const promoted = await rosterViaApi(apiRequest, organizationId);
      expect(
        promoted.members.find((member) => member.userId === colleague.userId)?.role,
        "the api should store the colleague as an admin",
      ).toBe("admin");

      await test.step("the colleague reloads and gains admin controls", async () => {
        await matePage.goto(routes.organizationMembers(slug));
        await expect(mateInvite, "an admin should be offered invites").toBeVisible();
        await matePage.goto(routes.organizationBilling(slug));
        await expect(matePage, "an admin should reach billing").toHaveURL(
          new RegExp(`${routes.organizationBilling(slug)}$`, "u"),
        );
        await expect(
          matePage.getByText(/^Renews on /u),
          "an admin should see the subscription's state",
        ).toBeVisible();
        await expect(
          matePage.getByRole("button", { name: SUBSCRIPTION_ACTION }),
          "an admin should not be offered subscription actions",
        ).toHaveCount(0);
      });

      await test.step("the owner makes the colleague a Member again", async () => {
        await page.reload();
        await pickRole(page, colleague, "Member");
      });

      await test.step("the colleague reloads and loses admin controls", async () => {
        await matePage.goto(routes.organizationMembers(slug));
        await expect(matePage.getByRole("heading", { name: "Members", exact: true })).toBeVisible();
        await expect(mateInvite, "a demoted member should lose invites").toHaveCount(0);
      });
    } finally {
      await mateContext?.close();
      if (mate !== undefined) {
        await removeColleague(apiRequest, organizationId, mate);
      }
      await deleteOrganization(apiRequest, organizationId);
    }
  });

  test("an owner removes a colleague after a confirm, the colleague leaves the roster, and their next visit to the organization finds nothing", async ({
    apiRequest,
    browser,
    page,
  }) => {
    const slug = uniqueSlug("tm-remove");
    const organizationId = await createOrganization(apiRequest, "Remove Member Organization", slug);
    let mate: Colleague | undefined;
    let mateContext: BrowserContext | undefined;

    try {
      const colleague = await addColleague(apiRequest, organizationId);
      mate = colleague;
      mateContext = await browser.newContext({
        baseURL: webOrigin,
        storageState: await colleague.apiRequest.storageState(),
      });
      await seedConsentCookie(mateContext);
      const matePage = await mateContext.newPage();
      const mateRow = page
        .getByRole("listitem")
        .filter({ hasText: colleague.name })
        .filter({ hasNotText: "(you)" });

      await test.step("the colleague opens the organization's Members page", async () => {
        await matePage.goto(routes.organizationMembers(slug));
        await expect(matePage.getByRole("heading", { name: "Members", exact: true })).toBeVisible();
      });

      await test.step("the owner finds Remove member in the colleague's menu", async () => {
        await page.goto(routes.organizationMembers(slug));
        await expectRowMenuItems(mateRow, colleague.name, ["Remove member"]);
      });

      await test.step("the owner removes the colleague", async () => {
        await chooseRowMenuItem(mateRow, colleague.name, "Remove member");
        const dialog = page.getByRole("dialog", { name: "Remove this member" });
        await expect(dialog).toBeVisible();
        await dialog.getByRole("button", { name: "Remove member", exact: true }).click();
        await expect(page.getByText(`Removed ${colleague.name}`, { exact: true })).toBeVisible();
      });

      await expect(mateRow, "the removed colleague should leave the roster").toHaveCount(0);
      await expect(
        page.getByRole("list", { name: "Members", exact: true }),
        "focus should move on from the row that left",
      ).toBeFocused();
      const roster = await rosterViaApi(apiRequest, organizationId);
      expect(
        roster.members.map((member) => member.userId),
        "the api should drop the removed colleague",
      ).not.toContain(colleague.userId);

      await test.step("the removed colleague opens the organization again and finds nothing there", async () => {
        await matePage.goto(routes.organizationMembers(slug));
        await expectNotFoundPage(matePage);
        await expect(
          matePage.getByRole("heading", { name: "Members", exact: true }),
          "the removed colleague should not see the organization's roster",
        ).toHaveCount(0);
      });
    } finally {
      await mateContext?.close();
      await mate?.apiRequest.dispose();
      await deleteOrganization(apiRequest, organizationId);
    }
  });
});

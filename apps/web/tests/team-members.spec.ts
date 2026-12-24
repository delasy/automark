import { emails, httpStatus, routes, time } from "@huglead/shared/constants";
import {
  INVITE_RESEND_THROTTLE_MS,
  TeamInviteResponseSchema,
  type TeamPlanResponse,
  type TeamResponse,
} from "@huglead/shared/dtos";
import type { APIRequestContext, BrowserContext, Locator, Page } from "@playwright/test";
import * as z from "zod";
import { planStatusLabels } from "../src/lib/plan-display.util";
import { expect, test, webOrigin } from "./fixtures";
import { seedConsentCookie } from "./support/consent";
import { expectNotFoundPage } from "./support/not-found";
import { recordRequests } from "./support/page-data";
import {
  chooseRowMenuItem,
  closeRowMenu,
  expectRowMenuItems,
  openRowMenu,
  rowActionsButton,
  rowMenuItem,
} from "./support/row-menu";
import { seedTeamSubscriptionViaApi } from "./support/team-subscription";
import {
  addTeammate,
  inviteTokenViaApi,
  removeTeammate,
  signUpThrowawayAccount,
  type Teammate,
} from "./support/teammate";
import { dismissTooltip, expectTooltip } from "./support/tooltip";
import { uniqueSlug } from "./support/unique";

const OWNER_MEMBER_CAP_MESSAGE =
  "Your Team plan includes 5 members. Upgrade to Business for up to 25 members.";
const ADMIN_MEMBER_CAP_MESSAGE =
  "This team's Team plan includes 5 members. Ask your team owner to upgrade to Business for up to 25 members.";
const READ_ONLY_PLAN_NOTICE = "Only the team owner can change the plan.";
const PLAN_ACTION_BUTTON =
  /^(?:Change plan|Switch to (?:annual|monthly)|Update payment method|Cancel subscription)/u;
const RESEND_COOLDOWN_HINT = "Wait a minute before resending";

function homeCard(page: Page, title: string): Locator {
  return page
    .getByRole("article")
    .filter({ has: page.getByRole("heading", { exact: true, level: 3, name: title }) });
}

function inviteEmail(prefix: string): string {
  return `${uniqueSlug(prefix)}@example.com`;
}

async function createTeam(
  apiRequest: APIRequestContext,
  name: string,
  slug: string,
): Promise<string> {
  const res = await apiRequest.post("/api/teams", { data: { name, slug } });
  expect(res.status(), "the team should be created").toBe(httpStatus.CREATED);
  const body = (await res.json()) as TeamResponse;
  return body.data.id;
}

async function deleteTeam(apiRequest: APIRequestContext, teamId: string): Promise<void> {
  const res = await apiRequest.delete(`/api/teams/${teamId}`);
  expect(res.status(), `deleting the team failed: ${await res.text()}`).toBe(httpStatus.OK);
}

async function leaveTeam(apiRequest: APIRequestContext, teamId: string): Promise<void> {
  const res = await apiRequest.post(`/api/teams/${teamId}/leave`);
  expect(res.status(), `leaving the team failed: ${await res.text()}`).toBe(httpStatus.OK);
}

async function inviteViaApi(
  apiRequest: APIRequestContext,
  teamId: string,
  email: string,
  role: "admin" | "member",
): Promise<string> {
  const res = await apiRequest.post(`/api/teams/${teamId}/invites`, {
    data: { email, role },
  });
  expect(res.status(), `inviting ${email} failed: ${await res.text()}`).toBe(httpStatus.CREATED);
  const body = TeamInviteResponseSchema.parse(await res.json());
  return body.data.id;
}

async function fillWithInvites(
  apiRequest: APIRequestContext,
  teamId: string,
  count: number,
): Promise<void> {
  for (let index = 0; index < count; index += 1) {
    await inviteViaApi(apiRequest, teamId, inviteEmail(`tm-cap-${index}`), "member");
  }
}

const RosterSchema = z.object({
  data: z.object({
    members: z.array(z.object({ role: z.string(), userId: z.string() })),
    invites: z.array(z.object({ email: z.string(), role: z.string() })),
  }),
});

type Roster = z.infer<typeof RosterSchema>["data"];

async function rosterViaApi(apiRequest: APIRequestContext, teamId: string): Promise<Roster> {
  const res = await apiRequest.get(`/api/teams/${teamId}/members`);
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

async function submitRefusedInvite(page: Page, email: string): Promise<void> {
  await openInviteModal(page);

  await page.getByLabel("Email").fill(email);
  const sendButton = page.getByRole("button", { name: "Send invite" });
  await expect(sendButton).toBeEnabled();
  await sendButton.click();
}

async function pickRole(page: Page, mate: Teammate, role: "Admin" | "Member"): Promise<void> {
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
    `the owner should be told the teammate is now ${role}`,
  ).toBeVisible();
}

test.describe("Team members page (authenticated, owner)", () => {
  test("validates the invite email and sends an Admin invite, picked in the dialog, that lands on the roster", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tm-invite");
    const teamId = await createTeam(apiRequest, "Invite Flow Team", slug);
    const email = inviteEmail("tm-invitee");
    const dialog = page.getByRole("dialog", { name: "Invite member" });
    const emailInput = page.getByLabel("Email");
    const roleSelect = dialog.getByRole("combobox", { name: "Role", exact: true });
    const sendButton = page.getByRole("button", { name: "Send invite" });

    try {
      await test.step("the owner opens the invite modal", async () => {
        await page.goto(routes.teamMembers(slug));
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
      const roster = await rosterViaApi(apiRequest, teamId);
      expect(
        roster.invites.map((invite) => ({ email: invite.email, role: invite.role })),
        "the api should hold the sent invite with the picked role",
      ).toContainEqual({ email, role: "admin" });
    } finally {
      await deleteTeam(apiRequest, teamId);
    }
  });

  test("surfaces a validation error when inviting an email that already belongs to a member", async ({
    apiRequest,
    page,
    testUser,
  }) => {
    const slug = uniqueSlug("tm-dupe");
    const teamId = await createTeam(apiRequest, "Dupe Invite Team", slug);
    const emailField = page.getByLabel("Email");

    try {
      await test.step("the owner invites their own email", async () => {
        await page.goto(routes.teamMembers(slug));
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
        "That email already belongs to a team member",
      );
      await expect(
        page.getByRole("heading", { level: 4, name: "Invite member" }),
        "the modal should stay open",
      ).toBeVisible();
      await expect(page.locator("[data-sonner-toast]"), "no toast should be shown").toHaveCount(0);
      const roster = await rosterViaApi(apiRequest, teamId);
      expect(roster.invites, "no invite should be created").toHaveLength(0);
    } finally {
      await deleteTeam(apiRequest, teamId);
    }
  });

  test("shows a pending invite with the role chip, a throttled Resend in its menu that explains itself on hover, and a working Revoke invite", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tm-pending");
    const teamId = await createTeam(apiRequest, "Pending Invite Team", slug);
    const email = inviteEmail("tm-pending");
    const row = invitedRow(page, email);
    const resend = resendItem(page, email);

    try {
      await inviteViaApi(apiRequest, teamId, email, "admin");

      await test.step("the owner opens the roster with a fresh admin invite", async () => {
        await page.goto(routes.teamMembers(slug));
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
      const roster = await rosterViaApi(apiRequest, teamId);
      expect(
        roster.invites.map((invite) => invite.email),
        "the api should drop the revoked invite",
      ).not.toContain(email);
    } finally {
      await deleteTeam(apiRequest, teamId);
    }
  });

  test("an open roster re-enables Resend once the invite's one-minute cooldown passes", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tm-cooldown");
    const teamId = await createTeam(apiRequest, "Resend Cooldown Team", slug);
    const email = inviteEmail("tm-cooldown");
    const resend = resendItem(page, email);

    try {
      await page.clock.install();
      await inviteViaApi(apiRequest, teamId, email, "member");

      await test.step("the owner opens the Members page and the fresh invite's menu", async () => {
        await page.goto(routes.teamMembers(slug));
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
        const answered = page.waitForResponse(`**/api/teams/${teamId}/invites/*/resend`);
        await resend.click();
        await answered;
        await expect(rowActionsButton(invitedRow(page, email), email)).toBeEnabled();
        await expect(rowActionsButton(invitedRow(page, email), email)).toBeFocused();
      });
    } finally {
      await deleteTeam(apiRequest, teamId);
    }
  });

  test("refuses an invite past the Team plan's member cap under the Email field, with a link to Billing", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tm-cap-owner");
    const teamId = await createTeam(apiRequest, "Member Cap Team", slug);
    const refusedEmail = inviteEmail("tm-cap-refused");
    const emailField = page.getByLabel("Email");

    try {
      await fillWithInvites(apiRequest, teamId, 4);

      await test.step("the owner invites a sixth member", async () => {
        await page.goto(routes.teamMembers(slug));
        await submitRefusedInvite(page, refusedEmail);
      });

      await expect(emailField, "the email field should be marked invalid").toHaveAttribute(
        "aria-invalid",
        "true",
      );
      await expect(emailField).toHaveAccessibleDescription(OWNER_MEMBER_CAP_MESSAGE);
      await expect(page.locator("[data-sonner-toast]"), "no toast should be shown").toHaveCount(0);
      await expect(page.getByRole("link", { name: "Contact sales", exact: true })).toHaveCount(0);
      await expect(emailField, "the typed email should be kept").toHaveValue(refusedEmail);

      const roster = await rosterViaApi(apiRequest, teamId);
      expect(roster.members, "the roster should keep only the owner").toHaveLength(1);
      expect(roster.invites, "the roster should keep the four earlier invites").toHaveLength(4);
      expect(roster.invites.map((invite) => invite.email)).not.toContain(refusedEmail);

      await test.step("the owner follows the Billing link", async () => {
        await page.getByRole("link", { name: "Open billing", exact: true }).click();
        await expect(page).toHaveURL(new RegExp(`${routes.teamBilling(slug)}$`, "u"));
      });
    } finally {
      await deleteTeam(apiRequest, teamId);
    }
  });

  test("refuses an invite past the Business plan's member cap under the Email field, with a link to sales", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tm-cap-business");
    const teamId = await createTeam(apiRequest, "Business Cap Team", slug);
    const refusedEmail = inviteEmail("tm-cap-refused");
    const dialog = page.getByRole("dialog", { name: "Invite member" });
    const emailField = dialog.getByLabel("Email");

    try {
      await seedTeamSubscriptionViaApi(apiRequest, teamId, { plan: "business", status: "active" });
      await fillWithInvites(apiRequest, teamId, 24);

      await test.step("the owner invites a twenty-sixth member", async () => {
        await page.goto(routes.teamMembers(slug));
        await submitRefusedInvite(page, refusedEmail);
      });

      await expect(emailField, "the email field should be marked invalid").toHaveAttribute(
        "aria-invalid",
        "true",
      );
      await expect(
        dialog.getByRole("link", { name: "Open billing", exact: true }),
        "no self-serve plan sits above Business",
      ).toHaveCount(0);

      const roster = await rosterViaApi(apiRequest, teamId);
      expect(roster.members, "the roster should keep only the owner").toHaveLength(1);
      expect(roster.invites, "the roster should keep the 24 earlier invites").toHaveLength(24);
      expect(roster.invites.map((invite) => invite.email)).not.toContain(refusedEmail);

      await expect(
        dialog.getByRole("link", { name: "Contact sales", exact: true }),
        "Contact sales should email the sales team",
      ).toHaveAttribute("href", `mailto:${emails.sales}`);
    } finally {
      await deleteTeam(apiRequest, teamId);
    }
  });

  test("an owner promotes a teammate to Admin and back, and the teammate's own session follows", async ({
    apiRequest,
    browser,
    page,
    testUser,
  }) => {
    const slug = uniqueSlug("tm-role");
    const teamId = await createTeam(apiRequest, "Role Change Team", slug);
    let mate: Teammate | undefined;
    let mateContext: BrowserContext | undefined;

    try {
      const teammate = await addTeammate(apiRequest, teamId);
      mate = teammate;
      mateContext = await browser.newContext({
        baseURL: webOrigin,
        storageState: await teammate.apiRequest.storageState(),
      });
      await seedConsentCookie(mateContext);
      const matePage = await mateContext.newPage();
      const mateInvite = matePage.getByRole("button", { name: "Invite member", exact: true });

      await test.step("the teammate opens the team as a Member", async () => {
        await matePage.goto(routes.teamMembers(slug));
        await expect(matePage.getByRole("heading", { name: "Members", exact: true })).toBeVisible();
        await expect(mateInvite, "a member should not be offered invites").toHaveCount(0);
        await expect(
          matePage
            .getByRole("listitem")
            .filter({ hasText: "(you)" })
            .getByRole("button", { name: "Leave team", exact: true }),
        ).toBeVisible();
        await expect(
          rowActionsButton(matePage),
          "a member who can't manage should see no row menu",
        ).toHaveCount(0);
        await matePage.goto(routes.teamBilling(slug));
        await expect(matePage, "a member should be sent from billing to settings").toHaveURL(
          new RegExp(`${routes.teamSettings(slug)}$`, "u"),
        );
      });

      await test.step("the owner opens the roster", async () => {
        await page.goto(routes.teamMembers(slug));
        const ownerRow = page.getByRole("listitem").filter({ hasText: testUser.email });
        await expect(ownerRow.getByText("Owner", { exact: true })).toBeVisible();
        await expect(ownerRow.getByText("(you)")).toBeVisible();
        await expect(
          ownerRow.getByRole("button", { name: "Leave team" }),
          "an owner should not be able to leave",
        ).toHaveCount(0);
        await expect(rowActionsButton(ownerRow), "an owner should not be removable").toHaveCount(0);
        await expectRowMenuItems(page, teammate.name, ["Remove member"]);
      });

      await test.step("the owner makes the teammate an Admin", async () => {
        await pickRole(page, teammate, "Admin");
      });

      const promoted = await rosterViaApi(apiRequest, teamId);
      expect(
        promoted.members.find((member) => member.userId === teammate.userId)?.role,
        "the api should store the teammate as an admin",
      ).toBe("admin");

      await test.step("the teammate reloads and gains admin controls", async () => {
        await matePage.goto(routes.teamMembers(slug));
        await expect(mateInvite, "an admin should be offered invites").toBeVisible();
        await matePage.goto(routes.teamBilling(slug));
        await expect(matePage, "an admin should reach billing").toHaveURL(
          new RegExp(`${routes.teamBilling(slug)}$`, "u"),
        );
        await expect(
          matePage.getByText(READ_ONLY_PLAN_NOTICE, { exact: true }),
          "an admin should see the plan read-only",
        ).toBeVisible();
        await expect(
          matePage.getByText(planStatusLabels.active, { exact: true }),
          "an admin should still see the team's active plan",
        ).toBeVisible();
        await expect(
          matePage.getByRole("button", { name: PLAN_ACTION_BUTTON }),
          "an admin should not be offered plan actions",
        ).toHaveCount(0);
      });

      await test.step("the owner makes the teammate a Member again", async () => {
        await page.reload();
        await pickRole(page, teammate, "Member");
      });

      await test.step("the teammate reloads and loses admin controls", async () => {
        await matePage.goto(routes.teamMembers(slug));
        await expect(matePage.getByRole("heading", { name: "Members", exact: true })).toBeVisible();
        await expect(mateInvite, "a demoted member should lose invites").toHaveCount(0);
      });
    } finally {
      await mateContext?.close();
      if (mate !== undefined) {
        await removeTeammate(apiRequest, teamId, mate);
      }
      await deleteTeam(apiRequest, teamId);
    }
  });

  test("the team home shows an owner members, plan and what's new, and a plain member no plan without asking for one", async ({
    apiRequest,
    browser,
    page,
  }) => {
    const slug = uniqueSlug("tm-home");
    const teamId = await createTeam(apiRequest, "Home Cards Team", slug);
    const subscriptionUrl = `**/api/teams/${teamId}/subscription`;
    let mate: Teammate | undefined;
    let mateContext: BrowserContext | undefined;

    try {
      mate = await addTeammate(apiRequest, teamId);
      await inviteViaApi(apiRequest, teamId, inviteEmail("tm-home"), "member");
      mateContext = await browser.newContext({
        baseURL: webOrigin,
        storageState: await mate.apiRequest.storageState(),
      });
      await seedConsentCookie(mateContext);
      const matePage = await mateContext.newPage();
      const planRequests = recordRequests(matePage, (request) =>
        new URL(request.url()).pathname.endsWith(`/teams/${teamId}/subscription`),
      );

      await test.step("the owner opens the team home", async () => {
        await page.goto(routes.teamHome(slug));
        const members = homeCard(page, "Members");
        await expect(members.getByText("2 of 5", { exact: true })).toBeVisible();
        await expect(
          members.getByText("One invite is waiting for a reply", { exact: true }),
        ).toBeVisible();
        await expect(homeCard(page, "Plan").getByText("Team", { exact: true })).toBeVisible();
        await expect(homeCard(page, "What's new")).toBeVisible();
        await expect(page.getByRole("article")).toHaveCount(3);
      });

      await test.step("a paused plan says so instead of a renewal date", async () => {
        await page.route(subscriptionUrl, async (route) => {
          const response = await route.fetch();
          const body = (await response.json()) as TeamPlanResponse;
          await route.fulfill({
            json: { ...body, data: { ...body.data, status: "paused" } },
            response,
          });
        });
        await page.reload();
        const plan = homeCard(page, "Plan");
        await expect(plan.getByText(planStatusLabels.paused, { exact: true })).toBeVisible();
        await expect(plan.getByText(/^Renews/u)).toHaveCount(0);
        await page.unroute(subscriptionUrl);
      });

      await test.step("the roster shows without the cap as soon as the plan fails once", async () => {
        let planAttempts = 0;
        await page.route(subscriptionUrl, async (route) => {
          planAttempts += 1;
          if (planAttempts === 1) {
            await route.fulfill({ status: httpStatus.INTERNAL_SERVER_ERROR });
          }
        });
        await page.reload();
        await expect(homeCard(page, "Members").getByText("2", { exact: true })).toBeVisible();
        await page.unroute(subscriptionUrl);
      });

      await test.step("the owner follows the Members card to the roster", async () => {
        await homeCard(page, "Members").getByRole("link", { name: "See members" }).click();
        await expect(page).toHaveURL(new RegExp(`${routes.teamMembers(slug)}$`, "u"));
      });

      await test.step("the plain member opens the team home", async () => {
        await matePage.goto(routes.teamHome(slug));
        await expect(
          homeCard(matePage, "Members").getByText("2", { exact: true }),
          "a plain member should see the count without the plan's cap",
        ).toBeVisible();
        await expect(homeCard(matePage, "What's new")).toBeVisible();
        await expect(matePage.getByRole("article")).toHaveCount(2);
        expect(planRequests, "a plain member's home should not ask for the plan").toHaveLength(0);
      });
    } finally {
      await mateContext?.close();
      if (mate !== undefined) {
        await removeTeammate(apiRequest, teamId, mate);
      }
      await deleteTeam(apiRequest, teamId);
    }
  });

  test("an owner removes a teammate after a confirm, the teammate leaves the roster, and their next visit to the team finds nothing", async ({
    apiRequest,
    browser,
    page,
  }) => {
    const slug = uniqueSlug("tm-remove");
    const teamId = await createTeam(apiRequest, "Remove Member Team", slug);
    let mate: Teammate | undefined;
    let mateContext: BrowserContext | undefined;

    try {
      const teammate = await addTeammate(apiRequest, teamId);
      mate = teammate;
      mateContext = await browser.newContext({
        baseURL: webOrigin,
        storageState: await teammate.apiRequest.storageState(),
      });
      await seedConsentCookie(mateContext);
      const matePage = await mateContext.newPage();
      const mateRow = page
        .getByRole("listitem")
        .filter({ hasText: teammate.name })
        .filter({ hasNotText: "(you)" });

      await test.step("the teammate opens the team's Members page", async () => {
        await matePage.goto(routes.teamMembers(slug));
        await expect(matePage.getByRole("heading", { name: "Members", exact: true })).toBeVisible();
      });

      await test.step("the owner finds Remove member in the teammate's menu", async () => {
        await page.goto(routes.teamMembers(slug));
        await expectRowMenuItems(mateRow, teammate.name, ["Remove member"]);
      });

      await test.step("the owner removes the teammate", async () => {
        await chooseRowMenuItem(mateRow, teammate.name, "Remove member");
        const dialog = page.getByRole("dialog", { name: "Remove this member" });
        await expect(dialog).toBeVisible();
        await dialog.getByRole("button", { name: "Remove member", exact: true }).click();
        await expect(page.getByText(`Removed ${teammate.name}`, { exact: true })).toBeVisible();
      });

      await expect(mateRow, "the removed teammate should leave the roster").toHaveCount(0);
      await expect(
        page.getByRole("list", { name: "Members", exact: true }),
        "focus should move on from the row that left",
      ).toBeFocused();
      const roster = await rosterViaApi(apiRequest, teamId);
      expect(
        roster.members.map((member) => member.userId),
        "the api should drop the removed teammate",
      ).not.toContain(teammate.userId);

      await test.step("the removed teammate opens the team again and finds nothing there", async () => {
        await matePage.goto(routes.teamMembers(slug));
        await expectNotFoundPage(matePage);
        await expect(
          matePage.getByRole("heading", { name: "Members", exact: true }),
          "the removed teammate should not see the team's roster",
        ).toHaveCount(0);
      });
    } finally {
      await mateContext?.close();
      await mate?.apiRequest.dispose();
      await deleteTeam(apiRequest, teamId);
    }
  });
});

test.describe("Team members page (authenticated, admin)", () => {
  test("refuses an invite past the Team plan's member cap under the Email field and tells an admin to ask the owner", async ({
    apiRequest,
    page,
    testUser,
  }) => {
    const ownerRequest = await signUpThrowawayAccount();
    const slug = uniqueSlug("tm-cap-admin");
    let joinedTeamId: string | undefined;
    const emailField = page.getByLabel("Email");

    try {
      const teamId = await createTeam(ownerRequest, "Admin Cap Team", slug);

      const adminInviteId = await inviteViaApi(ownerRequest, teamId, testUser.email, "admin");
      const token = await inviteTokenViaApi(ownerRequest, adminInviteId);
      const accepted = await apiRequest.post(`/api/invites/${token}/accept`);
      expect(accepted.status(), `accepting the admin invite failed: ${await accepted.text()}`).toBe(
        httpStatus.OK,
      );
      joinedTeamId = teamId;

      await fillWithInvites(ownerRequest, teamId, 3);

      await test.step("the admin invites a sixth member", async () => {
        await page.goto(routes.teamMembers(slug));
        await submitRefusedInvite(page, inviteEmail("tm-cap-refused"));
      });

      await expect(emailField, "the email field should be marked invalid").toHaveAttribute(
        "aria-invalid",
        "true",
      );
      await expect(emailField).toHaveAccessibleDescription(ADMIN_MEMBER_CAP_MESSAGE);
      await expect(page.locator("[data-sonner-toast]"), "no toast should be shown").toHaveCount(0);
      await expect(
        page.getByRole("link", { name: "Open billing" }),
        "an admin should not be sent to billing",
      ).toHaveCount(0);
      await expect(page.getByRole("link", { name: "Contact sales", exact: true })).toHaveCount(0);

      const roster = await rosterViaApi(ownerRequest, teamId);
      expect(roster.members, "the roster should keep the owner and the admin").toHaveLength(2);
      expect(roster.invites, "the roster should keep the three earlier invites").toHaveLength(3);
    } finally {
      try {
        if (joinedTeamId !== undefined) {
          await leaveTeam(apiRequest, joinedTeamId);
        }
      } finally {
        await ownerRequest.dispose();
      }
    }
  });
});

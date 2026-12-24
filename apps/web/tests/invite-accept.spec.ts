import { httpStatus, routes } from "@huglead/shared/constants";
import { TeamInviteResponseSchema, TeamResponseSchema } from "@huglead/shared/dtos";
import type { APIRequestContext, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { recordMainFrameUrls } from "./support/page-data";
import { expectRowMenuItems, rowActionsButton } from "./support/row-menu";
import { NAME_FIELD_NAME, TERMS_CHECKBOX_NAME } from "./support/signup";
import {
  disposeSubjects,
  openSubjectPage,
  signUpSubject,
  subjectTag,
  type Subject,
} from "./support/subject";
import type { ActiveTeam } from "./support/team";
import { seedTeamSubscriptionViaApi } from "./support/team-subscription";
import { inviteTokenViaApi } from "./support/teammate";

const UNKNOWN_TOKEN = "e2e-unknown-invite-token-000000000000";

function memberCapNotice(teamName: string): string {
  return (
    `${teamName} is at its plan's member limit, so you haven't joined yet. Ask the team owner ` +
    "to upgrade the plan. Your invite is still valid, so you can accept it once they do."
  );
}

async function createInvitingTeam(
  apiRequest: APIRequestContext,
  tag: string,
  label: string,
): Promise<ActiveTeam> {
  const created = await apiRequest.post("/api/teams", {
    data: { name: `${label} Team ${tag}`, slug: `e2e-${label.toLowerCase()}-${tag}` },
  });
  expect(created.status(), `creating the team failed: ${await created.text()}`).toBe(
    httpStatus.CREATED,
  );

  const { data } = TeamResponseSchema.parse(await created.json());
  return { id: data.id, name: data.name, slug: data.slug };
}

async function inviteToTeam(
  apiRequest: APIRequestContext,
  teamId: string,
  email: string,
): Promise<string> {
  const invited = await apiRequest.post(`/api/teams/${teamId}/invites`, {
    data: { email, role: "member" },
  });
  expect(invited.status(), `inviting ${email} failed: ${await invited.text()}`).toBe(
    httpStatus.CREATED,
  );

  return inviteTokenViaApi(
    apiRequest,
    TeamInviteResponseSchema.parse(await invited.json()).data.id,
  );
}

async function deleteTeam(apiRequest: APIRequestContext, teamId: string): Promise<void> {
  const res = await apiRequest.delete(`/api/teams/${teamId}`);
  expect(res.ok(), `deleting the team failed: ${await res.text()}`).toBe(true);
}

async function expectJoined(page: Page, team: ActiveTeam): Promise<void> {
  await expect(page.getByText(`You joined ${team.name}`, { exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: `Welcome to ${team.name}`, exact: true }),
  ).toBeVisible();
  await expect(page, "joining should open the team's home").toHaveURL(
    (url) => url.pathname === routes.teamHome(team.slug),
  );
}

test.describe("Invite accept page (authenticated)", () => {
  test("shows an Invite not found state for an unknown token", async ({ page }) => {
    await page.goto(routes.invite(UNKNOWN_TOKEN));

    await expect(page.getByRole("heading", { name: "Invite not found" })).toBeVisible();
    await expect(
      page.getByText(/This invitation link is invalid or no longer exists/),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Go home" })).toHaveAttribute("href", routes.home);
  });
});

test.describe("Accepting an invite (existing account)", () => {
  let invitee: Subject;
  let team: ActiveTeam;
  let token: string;

  test.beforeEach(async ({ apiRequest }) => {
    const tag = subjectTag();
    invitee = await signUpSubject(tag, "Invitee");
    team = await createInvitingTeam(apiRequest, tag, "Invite");
    token = await inviteToTeam(apiRequest, team.id, invitee.email);
  });

  test.afterEach(async ({ apiRequest }) => {
    try {
      await deleteTeam(apiRequest, team.id);
    } finally {
      await disposeSubjects([invitee]);
    }
  });

  test("a signed-in invitee accepts and lands in the team, and the inviter's roster lists them as a member", async ({
    browser,
    page,
  }) => {
    const { context: inviteeContext, page: inviteePage } = await openSubjectPage(browser, invitee);

    try {
      await test.step("the invitee opens the invite link", async () => {
        await inviteePage.goto(routes.invite(token));
        await expect(
          inviteePage.getByRole("heading", { name: `Join ${team.name}`, exact: true }),
        ).toBeVisible();
        await expect(inviteePage.getByText(invitee.email, { exact: true })).toBeVisible();
      });

      await test.step("accept and land on the team's home", async () => {
        await inviteePage.getByRole("button", { name: "Accept invitation", exact: true }).click();
        await expectJoined(inviteePage, team);
      });

      await test.step("reopening the used invite says it was already accepted, with a way home", async () => {
        await inviteePage.goto(routes.invite(token));
        await expect(
          inviteePage.getByText(`This invitation has already been accepted by ${invitee.email}.`, {
            exact: true,
          }),
        ).toBeVisible();
        await expect(
          inviteePage.getByText(invitee.email, { exact: true }),
          "the accepted page should name the invited address once",
        ).toHaveCount(1);
        await expect(
          inviteePage.getByRole("link", { name: "Go home", exact: true }),
        ).toHaveAttribute("href", routes.home);
        await expect(
          inviteePage.getByRole("button", { name: "Accept invitation", exact: true }),
        ).toHaveCount(0);
      });
    } finally {
      await inviteeContext.close();
    }

    await test.step("the inviter sees the invitee as an active member", async () => {
      await page.goto(routes.teamMembers(team.slug));

      const row = page.getByRole("listitem").filter({ hasText: invitee.email });
      await expect(row, "the roster should list the new member").toBeVisible();
      await expect(
        rowActionsButton(row, invitee.name),
        "an active member can be removed by the owner",
      ).toBeVisible();
      await expectRowMenuItems(row, invitee.name, ["Remove member"]);
      await expect(
        page.getByRole("listitem").filter({ hasText: invitee.email }).filter({
          hasText: "invited by",
        }),
        "the invite should no longer be pending",
      ).toHaveCount(0);
    });
  });

  test("a logged-out invitee reads who invited which address, logs in to accept with the address filled in, and joins", async ({
    context,
    page,
    testUser,
  }) => {
    await context.clearCookies();

    await test.step("open the invite while logged out", async () => {
      await page.goto(routes.invite(token));
      await expect(
        page.getByRole("heading", { name: `Join ${team.name}`, exact: true }),
      ).toBeVisible();
      await expect(
        page.getByText(`${testUser.name} invited ${invitee.email} to join as a Member.`, {
          exact: true,
        }),
      ).toBeVisible();
      await expect(
        page.getByText(invitee.email, { exact: true }),
        "the invited address should show once",
      ).toHaveCount(1);
      await expect(
        page.getByRole("link", { name: "Create an account", exact: true }),
      ).toBeVisible();
    });

    await test.step("Log in to accept opens login on the password step for the invited address", async () => {
      await page.getByRole("link", { name: "Log in to accept", exact: true }).click();
      await expect(page).toHaveURL(
        (url) =>
          url.pathname === routes.login &&
          url.searchParams.get("next") === routes.invite(token) &&
          url.searchParams.get("email") === invitee.email,
      );
      await expect(
        page.getByRole("heading", { name: "Enter your password", exact: true }),
      ).toBeVisible();
      await expect(page.getByText(invitee.email, { exact: true })).toBeVisible();
    });

    await test.step("sign in, return to the invite, accept and join", async () => {
      await page.getByLabel("Password", { exact: true }).fill(invitee.password);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(page).toHaveURL((url) => url.pathname === routes.invite(token));
      await page.getByRole("button", { name: "Accept invitation", exact: true }).click();
      await expectJoined(page, team);
    });
  });

  test("someone logged in as another address can't accept, and Switch account opens login for the invited address", async ({
    browser,
  }) => {
    const stranger = await signUpSubject(subjectTag(), "Stranger");
    const { context, page } = await openSubjectPage(browser, stranger);

    try {
      await test.step("open the invite as a different account", async () => {
        await page.goto(routes.invite(token));
        await expect(page.getByText(stranger.email, { exact: true })).toBeVisible();
        await expect(
          page.getByText(invitee.email, { exact: true }),
          "the invited address should show once",
        ).toHaveCount(1);
        await expect(
          page.getByRole("button", { name: "Accept invitation", exact: true }),
        ).toHaveCount(0);
      });

      await test.step("Switch account opens login for the invited address", async () => {
        await page.getByRole("button", { name: "Switch account", exact: true }).click();
        await expect(page).toHaveURL(
          (url) =>
            url.pathname === routes.login &&
            url.searchParams.get("next") === routes.invite(token) &&
            url.searchParams.get("email") === invitee.email,
        );
        await expect(
          page.getByRole("heading", { name: "Enter your password", exact: true }),
        ).toBeVisible();
        await expect(page.getByText(invitee.email, { exact: true })).toBeVisible();
      });
    } finally {
      await context.close();
      await disposeSubjects([stranger]);
    }
  });

  test("a full team keeps the invite usable, and Try again joins once the owner upgrades", async ({
    apiRequest,
    browser,
  }) => {
    const { context, page } = await openSubjectPage(browser, invitee);

    try {
      await seedTeamSubscriptionViaApi(apiRequest, team.id, { plan: "solo", status: "active" });

      await test.step("accepting while the team is full shows the member-limit notice", async () => {
        await page.goto(routes.invite(token));
        await page.getByRole("button", { name: "Accept invitation", exact: true }).click();

        await expect(page.getByText(memberCapNotice(team.name))).toBeVisible();
        await expect(
          page.getByText(/seat/iu),
          "the notice should not talk about seats",
        ).toHaveCount(0);
        await expect(page.getByRole("button", { name: "Accept invitation" })).toHaveCount(0);
        await expect(page, "the invitee stays on the invite").toHaveURL(
          (url) => url.pathname === routes.invite(token),
        );
      });

      await test.step("once the owner upgrades, Try again joins the team", async () => {
        await seedTeamSubscriptionViaApi(apiRequest, team.id, { plan: "team", status: "active" });
        await page.getByRole("button", { name: "Try again", exact: true }).click();
        await expectJoined(page, team);
      });
    } finally {
      await context.close();
    }
  });
});

test.describe("Invite accept page (guest)", () => {
  test.beforeEach(async ({ context }) => {
    await context.clearCookies();
  });

  test("shows an Invite not found state for an unknown token without redirecting to login", async ({
    page,
  }) => {
    await page.goto(routes.invite(UNKNOWN_TOKEN));

    await expect(page.getByRole("heading", { name: "Invite not found" })).toBeVisible();
    await expect(page, "a guest stays on the invite link").toHaveURL(
      (url) => url.pathname === routes.invite(UNKNOWN_TOKEN),
    );
  });

  test("signs a new invitee up through profile and review, then lands on the team's home with no team setup", async ({
    apiRequest,
    page,
  }) => {
    const tag = subjectTag();
    const email = `e2e-invitee-${tag}@example.com`;
    const team = await createInvitingTeam(apiRequest, tag, "Signup");

    try {
      const token = await inviteToTeam(apiRequest, team.id, email);
      const visited = recordMainFrameUrls(page);

      await test.step("open the invite and choose to create an account", async () => {
        await page.goto(routes.invite(token));
        await page.getByRole("link", { name: "Create an account" }).click();
        await expect(page.getByRole("heading", { name: "Set up your profile" })).toBeVisible();
        await expect(page.getByRole("button", { name: /^Back\b/u })).toHaveCount(0);
      });

      await test.step("enter a name and password", async () => {
        const nameField = page.getByRole("textbox", { name: NAME_FIELD_NAME });
        await expect(nameField).toHaveValue("");
        await nameField.fill("E2E Invitee");
        await page.getByLabel("Password", { exact: true }).fill("super-secret-12345");
        await page.getByRole("button", { name: "Continue", exact: true }).click();
      });

      await test.step("accept the terms and create the account", async () => {
        await expect(page.getByRole("heading", { name: "Review and accept" })).toBeVisible();
        await page.getByRole("checkbox", { name: TERMS_CHECKBOX_NAME }).check();

        const createButton = page.getByRole("button", { name: "Create account", exact: true });
        await expect(createButton).toBeEnabled();
        await createButton.click();

        await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
      });

      await test.step("accept the invite and land on the team with no team setup", async () => {
        await page.goto(routes.invite(token));
        await page.getByRole("button", { name: "Accept invitation", exact: true }).click();
        await expectJoined(page, team);
        expect(
          visited.filter((url) => url.includes(routes.onboarding)),
          "an invitee should never pass through team setup",
        ).toEqual([]);
      });
    } finally {
      await deleteTeam(apiRequest, team.id);
    }
  });
});

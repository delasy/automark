import { httpStatus, routes, time } from "@automark/shared/constants";
import { TeamListResponseSchema, type TeamDto, type TeamResponse } from "@automark/shared/dtos";
import type { APIRequestContext, BrowserContext, Locator, Page } from "@playwright/test";
import { expect, test, webOrigin } from "./fixtures";
import { seedConsentCookie } from "./support/consent";
import { isTeamSeenRequest, recordRequests } from "./support/page-data";
import { expectHydrated } from "./support/react-hydration";
import { generalHeading } from "./support/sidebar";
import {
  addTeammate,
  removeTeammate,
  signUpThrowawayAccount,
  type Teammate,
} from "./support/teammate";
import { uniqueSlug } from "./support/unique";

const ONLY_TEAM_BLOCK = "Create another team first.";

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

async function listTeams(apiRequest: APIRequestContext): Promise<TeamDto[]> {
  const list = await apiRequest.get("/api/teams");
  expect(list.ok(), "the team list should be readable").toBeTruthy();
  return TeamListResponseSchema.parse(await list.json()).data;
}

async function teamViaApi(
  apiRequest: APIRequestContext,
  teamId: string,
): Promise<TeamDto | undefined> {
  return (await listTeams(apiRequest)).find((team) => team.id === teamId);
}

async function deleteTeamIfPresent(apiRequest: APIRequestContext, teamId: string): Promise<void> {
  if ((await teamViaApi(apiRequest, teamId)) !== undefined) {
    await apiRequest.delete(`/api/teams/${teamId}`);
  }
}

async function newestSurvivingSlug(
  apiRequest: APIRequestContext,
  deletedTeamId: string,
): Promise<string> {
  const survivor = (await listTeams(apiRequest)).find((team) => team.id !== deletedTeamId);

  if (survivor === undefined) {
    throw new Error("newestSurvivingSlug: the signed-in user has no other team");
  }

  return survivor.slug;
}

function deleteTeamButton(page: Page): Locator {
  return page.getByRole("button", { name: "Delete team", exact: true });
}

function deleteConfirmHeading(page: Page): Locator {
  return page.getByRole("heading", { level: 4, name: "Delete team" });
}

function teamSaveButton(page: Page): Locator {
  return page.getByRole("main").getByRole("button", { name: "Save", exact: true });
}

async function expectDeleteBlocked(page: Page, reason: string): Promise<void> {
  await expect(page.getByText(reason, { exact: true })).toBeVisible();
  await expect(deleteTeamButton(page), "a blocked team should not be deletable").toBeDisabled();
  await expect(deleteConfirmHeading(page)).toHaveCount(0);
}

async function typeInto(input: Locator, value: string): Promise<void> {
  await input.click();
  await input.press("ControlOrMeta+a");
  await input.press("Delete");
  await input.pressSequentially(value, { delay: 50 });
  await expect(input).toHaveValue(value);
}

test.describe("Team settings page (authenticated)", () => {
  test("one Save under name and slug stays disabled until either changes, and a new name alone saves and survives a reload", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("ts-rename");
    const teamId = await createTeam(apiRequest, "Rename Team", slug);
    const nameInput = page.getByLabel("Team name");
    const save = teamSaveButton(page);

    try {
      await test.step("the owner opens settings with the name and slug prefilled", async () => {
        await page.goto(routes.teamSettings(slug));
        await expect(nameInput).toHaveValue("Rename Team");
        await expect(page.getByLabel("Slug")).toHaveValue(slug);
        await expect(save, "name and slug should share one Save").toHaveCount(1);
        await expect(save, "an unchanged team should not be savable").toBeDisabled();
      });

      await test.step("the owner types the old name back", async () => {
        await typeInto(nameInput, "Rename Team x");
        await expect(save, "a changed name should be savable").toBeEnabled();
        await typeInto(nameInput, "Rename Team");
        await expect(save, "the unchanged name should not be savable").toBeDisabled();
      });

      await test.step("the owner saves a new name", async () => {
        await typeInto(nameInput, "Rename Team v2");
        await expect(save, "a changed name should be savable").toBeEnabled();
        await save.click();
        await expect(save, "the saved name should leave nothing to save").toBeDisabled();
        await expect(page, "a name change keeps the address").toHaveURL(
          new RegExp(`/${slug}/settings$`, "u"),
        );
      });

      await test.step("the owner reloads the page", async () => {
        await page.reload();
        await expect(nameInput, "the saved name should be prefilled").toHaveValue("Rename Team v2");
      });

      expect((await teamViaApi(apiRequest, teamId))?.name, "the api should store the name").toBe(
        "Rename Team v2",
      );
    } finally {
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });

  test("a name saved elsewhere while the page is open replaces the untouched name field, so Save stays disabled", async ({
    apiRequest,
    context,
    page,
  }) => {
    const slug = uniqueSlug("ts-remote");
    const teamId = await createTeam(apiRequest, "Remote Team", slug);
    const nameInput = page.getByLabel("Team name");
    const save = teamSaveButton(page);

    try {
      await test.step("the owner opens settings with the name prefilled", async () => {
        const seenWrites = recordRequests(page, (request) => isTeamSeenRequest(request, teamId));

        await page.clock.install();
        await page.goto(routes.teamSettings(slug));
        await expect(nameInput).toHaveValue("Remote Team");
        await expect(save).toBeDisabled();
        await expectHydrated(nameInput, "the name field");
        await expect
          .poll(() => seenWrites.length, {
            message: "the page records the team as seen, which refreshes its cached teams",
          })
          .toBeGreaterThan(0);
      });

      await test.step("the team is renamed in another session, and the page reloads its teams once they go stale", async () => {
        const res = await apiRequest.patch(`/api/teams/${teamId}`, {
          data: { name: "Remote Team v2" },
        });
        expect(res.ok(), `renaming the team failed: ${await res.text()}`).toBe(true);

        const teamReads = recordRequests(page, (request) => request.url().endsWith("/api/teams"));
        await page.clock.fastForward(time.TWO_MINUTES);
        await context.setOffline(true);
        await context.setOffline(false);
        await expect
          .poll(() => teamReads.length, { message: "the page should refetch its teams" })
          .toBeGreaterThan(0);
      });

      await test.step("the name field shows the new name with nothing to save", async () => {
        await expect(nameInput).toHaveValue("Remote Team v2");
        await expect(save, "the other session's name should not be savable back").toBeDisabled();
      });
    } finally {
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });

  test("rejects a linky or angle-bracket team name with an inline error", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("ts-sanitize");
    const teamId = await createTeam(apiRequest, "Sanitize Team", slug);
    const nameInput = page.getByLabel("Team name");
    const nameSave = teamSaveButton(page);

    try {
      await page.goto(routes.teamSettings(slug));
      await expect(nameInput).toHaveValue("Sanitize Team");

      await test.step("the owner types a name with a link", async () => {
        await typeInto(nameInput, "join www.evil.com");
        await expect(page.getByText("Cannot contain links", { exact: true })).toBeVisible();
        await expect(nameSave, "a linky name should not be savable").toBeDisabled();
      });

      await test.step("the owner types a name with angle brackets", async () => {
        await typeInto(nameInput, "Sanitize <Team>");
        await expect(
          page.getByText("Cannot contain < or > characters", { exact: true }),
        ).toBeVisible();
        await expect(nameSave, "angle brackets should not be savable").toBeDisabled();
      });

      expect((await teamViaApi(apiRequest, teamId))?.name, "the api should keep the old name").toBe(
        "Sanitize Team",
      );
    } finally {
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });

  test("changing both name and slug and saving updates both in one request and moves the page to the new slug's URL", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("ts-slugsave");
    const teamId = await createTeam(apiRequest, "Slug Save Team", slug);
    const nameInput = page.getByLabel("Team name");
    const slugInput = page.getByLabel("Slug");
    const save = teamSaveButton(page);
    const nextSlug = uniqueSlug("ts-slugsave-next");
    const teamUpdates = recordRequests(
      page,
      (request) =>
        request.method() === "PATCH" &&
        new URL(request.url()).pathname.endsWith(`/api/teams/${teamId}`),
    );

    try {
      await test.step("the owner retypes the current slug", async () => {
        await page.goto(routes.teamSettings(slug));
        await expect(slugInput).toHaveValue(slug);
        await typeInto(slugInput, `${slug}x`);
        await typeInto(slugInput, slug);
        await expect(save, "the team's own slug should not be savable").toBeDisabled();
      });

      await test.step("the owner types a new name and a free slug", async () => {
        await typeInto(nameInput, "Slug Save Team v2");
        await typeInto(slugInput, nextSlug);
        await expect(save, "a new name and an available slug should be savable").toBeEnabled();
      });

      await test.step("the owner saves", async () => {
        await save.click();
        await expect(page, "settings should move to the new slug").toHaveURL(
          new RegExp(`/${nextSlug}/settings$`, "u"),
        );
      });

      await expect(generalHeading(page)).toBeVisible();
      await expect(nameInput).toHaveValue("Slug Save Team v2");
      await expect(slugInput).toHaveValue(nextSlug);
      expect(teamUpdates, "name and slug should save in one request").toHaveLength(1);
      const stored = await teamViaApi(apiRequest, teamId);
      expect(
        { name: stored?.name, slug: stored?.slug },
        "the api should store both the name and the slug",
      ).toEqual({ name: "Slug Save Team v2", slug: nextSlug });
    } finally {
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });

  test("a team can be deleted with a strong type-the-name confirmation", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("ts-del");
    const teamId = await createTeam(apiRequest, "Deletable Team", slug);

    try {
      const survivingSlug = await newestSurvivingSlug(apiRequest, teamId);
      const confirmInput = page.getByLabel("Type the team name to confirm");
      const confirmButton = page.getByRole("button", { name: "Delete team" }).last();

      await test.step("the owner opens the delete confirmation", async () => {
        await page.goto(routes.teamSettings(slug));
        await page.getByRole("button", { name: "Delete team" }).click();
        await expect(deleteConfirmHeading(page)).toBeVisible();
        await expect(confirmInput).toHaveValue("");
        await expect(confirmButton, "delete should wait for the typed name").toBeDisabled();
      });

      await test.step("the owner types the team name and confirms", async () => {
        await confirmInput.fill("Deletable Team");
        await expect(confirmButton).toBeEnabled();
        await confirmButton.click();
        await expect(page.getByText("Team deleted", { exact: true })).toBeVisible();
      });

      await expect(page, "the owner should land on another team").toHaveURL(
        new RegExp(`/${survivingSlug}$`, "u"),
      );
      await expect(page.getByRole("heading", { name: /^Welcome to /u })).toBeVisible();
      expect(
        await teamViaApi(apiRequest, teamId),
        "the api should no longer list the deleted team",
      ).toBeUndefined();
    } finally {
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });

  test("an owner's only team cannot be deleted, and the Delete team row says to create another team first", async ({
    browser,
  }) => {
    const soloRequest = await signUpThrowawayAccount();
    const slug = uniqueSlug("ts-only");
    let soloContext: BrowserContext | undefined;

    try {
      await createTeam(soloRequest, "Only Team", slug);
      soloContext = await browser.newContext({
        baseURL: webOrigin,
        storageState: await soloRequest.storageState(),
      });
      await seedConsentCookie(soloContext);
      const page = await soloContext.newPage();

      await test.step("the owner of a single empty team opens its settings", async () => {
        await page.goto(routes.teamSettings(slug));
        await expectDeleteBlocked(page, ONLY_TEAM_BLOCK);
      });
    } finally {
      try {
        await soloContext?.close();
      } finally {
        await soloRequest.dispose();
      }
    }
  });
});

test.describe("Team settings page (member)", () => {
  test("a member reads the team name and slug but cannot edit or delete the team", async ({
    apiRequest,
    browser,
  }) => {
    const slug = uniqueSlug("ts-member");
    const teamId = await createTeam(apiRequest, "Member View Team", slug);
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
      const page = await mateContext.newPage();
      const main = page.getByRole("main");

      await test.step("the member opens team settings", async () => {
        await page.goto(routes.teamSettings(slug));

        await expect(generalHeading(page)).toBeVisible();
        await expect(main.getByText("Member View Team", { exact: true })).toBeVisible();
        await expect(main.getByText(slug, { exact: true })).toBeVisible();
      });

      await test.step("the member finds nothing to edit or delete", async () => {
        await expect(page.getByLabel("Team name"), "a member should get no name field").toHaveCount(
          0,
        );
        await expect(page.getByLabel("Slug"), "a member should get no slug field").toHaveCount(0);
        await expect(
          main.getByRole("button", { name: "Save", exact: true }),
          "a member should get no Save",
        ).toHaveCount(0);
        await expect(deleteTeamButton(page), "a member should not be offered delete").toHaveCount(
          0,
        );
      });
    } finally {
      await mateContext?.close();
      if (mate !== undefined) {
        await removeTeammate(apiRequest, teamId, mate);
      }
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });
});

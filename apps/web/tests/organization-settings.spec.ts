import { httpStatus, routes, time } from "@huglead/shared/constants";
import {
  OrganizationListResponseSchema,
  type OrganizationDto,
  type OrganizationResponse,
} from "@huglead/shared/dtos";
import type { APIRequestContext, BrowserContext, Locator, Page } from "@playwright/test";
import { expect, test, webOrigin } from "./fixtures";
import {
  addColleague,
  removeColleague,
  signUpThrowawayAccount,
  type Colleague,
} from "./support/colleague";
import { expectInAppConnectPage } from "./support/connect-page";
import { seedConsentCookie } from "./support/consent";
import { expectLeadsPage } from "./support/leads-page";
import { expectNotFoundPage } from "./support/not-found";
import { isOrganizationSeenRequest, recordRequests } from "./support/page-data";
import { expectHydrated } from "./support/react-hydration";
import { generalHeading, settingsLinks, sidebarLinks } from "./support/sidebar";
import { uniqueSlug } from "./support/unique";

const ONLY_ORGANIZATION_BLOCK = "You can't delete your only organization.";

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

async function listOrganizations(apiRequest: APIRequestContext): Promise<OrganizationDto[]> {
  const list = await apiRequest.get("/api/organizations");
  expect(list.ok(), "the organization list should be readable").toBeTruthy();
  return OrganizationListResponseSchema.parse(await list.json()).data;
}

async function organizationViaApi(
  apiRequest: APIRequestContext,
  organizationId: string,
): Promise<OrganizationDto | undefined> {
  return (await listOrganizations(apiRequest)).find(
    (organization) => organization.id === organizationId,
  );
}

async function deleteOrganizationIfPresent(
  apiRequest: APIRequestContext,
  organizationId: string,
): Promise<void> {
  if ((await organizationViaApi(apiRequest, organizationId)) !== undefined) {
    await apiRequest.delete(`/api/organizations/${organizationId}`);
  }
}

function deleteOrganizationButton(page: Page): Locator {
  return page.getByRole("button", { name: "Delete organization", exact: true });
}

function deleteConfirmHeading(page: Page): Locator {
  return page.getByRole("heading", { level: 4, name: "Delete organization" });
}

function organizationSaveButton(page: Page): Locator {
  return page.getByRole("main").getByRole("button", { name: "Save", exact: true });
}

async function expectDeleteBlocked(page: Page, reason: string): Promise<void> {
  await expect(page.getByText(reason, { exact: true })).toBeVisible();
  await expect(
    deleteOrganizationButton(page),
    "a blocked organization should not be deletable",
  ).toBeDisabled();
  await expect(deleteConfirmHeading(page)).toHaveCount(0);
}

async function typeInto(input: Locator, value: string): Promise<void> {
  await input.click();
  await input.press("ControlOrMeta+a");
  await input.press("Delete");
  await input.pressSequentially(value, { delay: 50 });
  await expect(input).toHaveValue(value);
}

test.describe("Organization settings page (authenticated)", () => {
  test("settings bring their own section list, whose Back returns to the page before, also after a reload", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("ts-sections");
    const organizationId = await createOrganization(apiRequest, "Sections Organization", slug);
    const members = settingsLinks(page).filter({ hasText: "Members" });

    try {
      await test.step("the owner opens settings from Connect", async () => {
        await page.goto(routes.organizationConnect(slug));
        await sidebarLinks(page).filter({ hasText: "Settings" }).click();
        await expect(generalHeading(page)).toBeVisible();
        await expect(settingsLinks(page)).toHaveText(["Back", "General", "Members", "Billing"]);
        await expect(sidebarLinks(page), "the main list should give way").toHaveCount(0);
      });

      await test.step("the owner opens Members, which becomes the marked section", async () => {
        await expect(members).not.toHaveAttribute("aria-current");
        await members.click();
        await expect(page.getByRole("heading", { level: 1, name: "Members" })).toBeVisible();
        await expect(members).toHaveAttribute("aria-current", "page");
      });

      await test.step("the owner reloads and goes back", async () => {
        await page.reload();
        await settingsLinks(page).filter({ hasText: "Back" }).click();
        await expect(page).toHaveURL((url) => url.pathname === routes.organizationConnect(slug));
        await expectInAppConnectPage(page);
      });

      await test.step("the owner opens a section that doesn't exist", async () => {
        await page.goto(routes.organizationPath(slug, ["settings", "unknown"]));
        await expectNotFoundPage(page);
      });
    } finally {
      await deleteOrganizationIfPresent(apiRequest, organizationId);
    }
  });

  test("one Save under name and slug stays disabled until either changes, and a new name alone saves and survives a reload", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("ts-rename");
    const organizationId = await createOrganization(apiRequest, "Rename Organization", slug);
    const nameInput = page.getByLabel("Organization name");
    const save = organizationSaveButton(page);

    try {
      await test.step("the owner opens settings with the name and slug prefilled", async () => {
        await page.goto(routes.organizationSettings(slug));
        await expect(nameInput).toHaveValue("Rename Organization");
        await expect(page.getByLabel("Slug")).toHaveValue(slug);
        await expect(save, "name and slug should share one Save").toHaveCount(1);
        await expect(save, "an unchanged organization should not be savable").toBeDisabled();
      });

      await test.step("the owner types the old name back", async () => {
        await typeInto(nameInput, "Rename Organization x");
        await expect(save, "a changed name should be savable").toBeEnabled();
        await typeInto(nameInput, "Rename Organization");
        await expect(save, "the unchanged name should not be savable").toBeDisabled();
      });

      await test.step("the owner saves a new name", async () => {
        await typeInto(nameInput, "Rename Organization v2");
        await expect(save, "a changed name should be savable").toBeEnabled();
        await save.click();
        await expect(save, "the saved name should leave nothing to save").toBeDisabled();
        await expect(page, "a name change keeps the address").toHaveURL(
          new RegExp(`/${slug}/settings$`, "u"),
        );
      });

      await test.step("the owner reloads the page", async () => {
        await page.reload();
        await expect(nameInput, "the saved name should be prefilled").toHaveValue(
          "Rename Organization v2",
        );
      });

      expect(
        (await organizationViaApi(apiRequest, organizationId))?.name,
        "the api should store the name",
      ).toBe("Rename Organization v2");
    } finally {
      await deleteOrganizationIfPresent(apiRequest, organizationId);
    }
  });

  test("a name saved elsewhere while the page is open replaces the untouched name field, so Save stays disabled", async ({
    apiRequest,
    context,
    page,
  }) => {
    const slug = uniqueSlug("ts-remote");
    const organizationId = await createOrganization(apiRequest, "Remote Organization", slug);
    const nameInput = page.getByLabel("Organization name");
    const save = organizationSaveButton(page);

    try {
      await test.step("the owner opens settings with the name prefilled", async () => {
        const seenWrites = recordRequests(page, (request) =>
          isOrganizationSeenRequest(request, organizationId),
        );

        await page.clock.install();
        await page.goto(routes.organizationSettings(slug));
        await expect(nameInput).toHaveValue("Remote Organization");
        await expect(save).toBeDisabled();
        await expectHydrated(nameInput, "the name field");
        await expect
          .poll(() => seenWrites.length, {
            message:
              "the page records the organization as seen, which refreshes its cached organizations",
          })
          .toBeGreaterThan(0);
      });

      await test.step("the organization is renamed in another session, and the page reloads its organizations once they go stale", async () => {
        const res = await apiRequest.patch(`/api/organizations/${organizationId}`, {
          data: { name: "Remote Organization v2" },
        });
        expect(res.ok(), `renaming the organization failed: ${await res.text()}`).toBe(true);

        const organizationReads = recordRequests(page, (request) =>
          request.url().endsWith("/api/organizations"),
        );
        await page.clock.fastForward(time.TWO_MINUTES);
        await context.setOffline(true);
        await context.setOffline(false);
        await expect
          .poll(() => organizationReads.length, {
            message: "the page should refetch its organizations",
          })
          .toBeGreaterThan(0);
      });

      await test.step("the name field shows the new name with nothing to save", async () => {
        await expect(nameInput).toHaveValue("Remote Organization v2");
        await expect(save, "the other session's name should not be savable back").toBeDisabled();
      });
    } finally {
      await deleteOrganizationIfPresent(apiRequest, organizationId);
    }
  });

  test("rejects a linky or angle-bracket organization name with an inline error", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("ts-sanitize");
    const organizationId = await createOrganization(apiRequest, "Sanitize Organization", slug);
    const nameInput = page.getByLabel("Organization name");
    const nameSave = organizationSaveButton(page);

    try {
      await page.goto(routes.organizationSettings(slug));
      await expect(nameInput).toHaveValue("Sanitize Organization");

      await test.step("the owner types a name with a link", async () => {
        await typeInto(nameInput, "join www.evil.com");
        await expect(page.getByText("Cannot contain links", { exact: true })).toBeVisible();
        await expect(nameSave, "a linky name should not be savable").toBeDisabled();
      });

      await test.step("the owner types a name with angle brackets", async () => {
        await typeInto(nameInput, "Sanitize <Organization>");
        await expect(
          page.getByText("Cannot contain < or > characters", { exact: true }),
        ).toBeVisible();
        await expect(nameSave, "angle brackets should not be savable").toBeDisabled();
      });

      expect(
        (await organizationViaApi(apiRequest, organizationId))?.name,
        "the api should keep the old name",
      ).toBe("Sanitize Organization");
    } finally {
      await deleteOrganizationIfPresent(apiRequest, organizationId);
    }
  });

  test("changing both name and slug and saving updates both in one request and moves the page to the new slug's URL", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("ts-slugsave");
    const organizationId = await createOrganization(apiRequest, "Slug Save Organization", slug);
    const nameInput = page.getByLabel("Organization name");
    const slugInput = page.getByLabel("Slug");
    const save = organizationSaveButton(page);
    const nextSlug = uniqueSlug("ts-slugsave-next");
    const organizationUpdates = recordRequests(
      page,
      (request) =>
        request.method() === "PATCH" &&
        new URL(request.url()).pathname.endsWith(`/api/organizations/${organizationId}`),
    );

    try {
      await test.step("the owner retypes the current slug", async () => {
        await page.goto(routes.organizationSettings(slug));
        await expect(slugInput).toHaveValue(slug);
        await typeInto(slugInput, `${slug}x`);
        await typeInto(slugInput, slug);
        await expect(save, "the organization's own slug should not be savable").toBeDisabled();
      });

      await test.step("the owner types a new name and a free slug", async () => {
        await typeInto(nameInput, "Slug Save Organization v2");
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
      await expect(nameInput).toHaveValue("Slug Save Organization v2");
      await expect(slugInput).toHaveValue(nextSlug);
      expect(organizationUpdates, "name and slug should save in one request").toHaveLength(1);
      const stored = await organizationViaApi(apiRequest, organizationId);
      expect(
        { name: stored?.name, slug: stored?.slug },
        "the api should store both the name and the slug",
      ).toEqual({ name: "Slug Save Organization v2", slug: nextSlug });
    } finally {
      await deleteOrganizationIfPresent(apiRequest, organizationId);
    }
  });

  test("an organization can be deleted with a strong type-the-name confirmation", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("ts-del");
    const organizationId = await createOrganization(apiRequest, "Deletable Organization", slug);

    try {
      const confirmInput = page.getByLabel("Type the organization name to confirm");
      const confirmButton = page.getByRole("button", { name: "Delete organization" }).last();

      await test.step("the owner opens the delete confirmation", async () => {
        await page.goto(routes.organizationSettings(slug));
        await page.getByRole("button", { name: "Delete organization" }).click();
        await expect(deleteConfirmHeading(page)).toBeVisible();
        await expect(confirmInput).toHaveValue("");
        await expect(confirmButton, "delete should wait for the typed name").toBeDisabled();
      });

      await test.step("the owner types the organization name and confirms", async () => {
        await confirmInput.fill("Deletable Organization");
        await expect(confirmButton).toBeEnabled();
        await confirmButton.click();
        await expect(page.getByText("Organization deleted", { exact: true })).toBeVisible();
      });

      await expectLeadsPage(page);
      expect(
        await organizationViaApi(apiRequest, organizationId),
        "the api should no longer list the deleted organization",
      ).toBeUndefined();
    } finally {
      await deleteOrganizationIfPresent(apiRequest, organizationId);
    }
  });

  test("an owner's only organization cannot be deleted, and the Delete organization row says so", async ({
    browser,
  }) => {
    const soloRequest = await signUpThrowawayAccount();
    const slug = uniqueSlug("ts-only");
    let soloContext: BrowserContext | undefined;

    try {
      await createOrganization(soloRequest, "Only Organization", slug);
      soloContext = await browser.newContext({
        baseURL: webOrigin,
        storageState: await soloRequest.storageState(),
      });
      await seedConsentCookie(soloContext);
      const page = await soloContext.newPage();

      await test.step("the owner of a single empty organization opens its settings", async () => {
        await page.goto(routes.organizationSettings(slug));
        await expectDeleteBlocked(page, ONLY_ORGANIZATION_BLOCK);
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

test.describe("Organization settings page (member)", () => {
  test("a member reads the organization name and slug but cannot edit or delete the organization", async ({
    apiRequest,
    browser,
  }) => {
    const slug = uniqueSlug("ts-member");
    const organizationId = await createOrganization(apiRequest, "Member View Organization", slug);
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
      const page = await mateContext.newPage();
      const main = page.getByRole("main");

      await test.step("the member opens organization settings", async () => {
        await page.goto(routes.organizationSettings(slug));

        await expect(generalHeading(page)).toBeVisible();
        await expect(main.getByText("Member View Organization", { exact: true })).toBeVisible();
        await expect(main.getByText(slug, { exact: true })).toBeVisible();
      });

      await test.step("the member finds nothing to edit or delete", async () => {
        await expect(
          page.getByLabel("Organization name"),
          "a member should get no name field",
        ).toHaveCount(0);
        await expect(page.getByLabel("Slug"), "a member should get no slug field").toHaveCount(0);
        await expect(
          main.getByRole("button", { name: "Save", exact: true }),
          "a member should get no Save",
        ).toHaveCount(0);
        await expect(
          deleteOrganizationButton(page),
          "a member should not be offered delete",
        ).toHaveCount(0);
      });
    } finally {
      await mateContext?.close();
      if (mate !== undefined) {
        await removeColleague(apiRequest, organizationId, mate);
      }
      await deleteOrganizationIfPresent(apiRequest, organizationId);
    }
  });
});

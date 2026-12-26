import { defaultTrackedEvents, httpStatus, routes, time } from "@huglead/shared/constants";
import {
  OrganizationListResponseSchema,
  type OrganizationDto,
  type OrganizationResponse,
} from "@huglead/shared/dtos";
import type { APIRequestContext, BrowserContext, Locator, Page } from "@playwright/test";
import { expect, test, webOrigin } from "./fixtures";
import { PNG_1X1, stubCdnLogos, stubR2Storage } from "./support/attachments";
import {
  addColleague,
  removeColleague,
  signUpThrowawayAccount,
  type Colleague,
} from "./support/colleague";
import { expectInAppConnectPage } from "./support/connect-page";
import { seedConsentCookie } from "./support/consent";
import { CORS_HEADERS } from "./support/cors";
import { expectLeadsPage } from "./support/leads-page";
import { expectNotFoundPage } from "./support/not-found";
import { startWithoutWebsite } from "./support/onboarding";
import { productOf, seedProductViaApi } from "./support/organization-product";
import { isOrganizationSeenRequest, recordRequests } from "./support/page-data";
import { expectHydrated } from "./support/react-hydration";
import {
  organizationSettingsHeading,
  organizationSwitcherButton,
  settingsLinks,
  sidebarLinks,
} from "./support/sidebar";
import {
  createSubjectOrganization,
  disposeSubjects,
  openSubjectPage,
  signUpSubject,
  subjectTag,
} from "./support/subject";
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

function nameSlugForm(page: Page): Locator {
  return page.locator("form").filter({ has: page.getByLabel("Slug", { exact: true }) });
}

function websiteForm(page: Page): Locator {
  return page.locator("form").filter({ has: page.getByLabel("Website", { exact: true }) });
}

function slugWarning(page: Page): Locator {
  return page.getByRole("main").getByRole("alert").filter({ hasText: "new address" });
}

function leaveDialog(page: Page): Locator {
  return page.getByRole("dialog", { name: "Leave without saving?", exact: true });
}

async function confirmDelete(page: Page, organizationName: string): Promise<void> {
  const dialog = page.getByRole("dialog", { name: "Delete organization", exact: true });
  const confirm = dialog.getByRole("button", { name: "Delete organization", exact: true });
  const confirmInput = dialog.getByLabel("Type the organization name to confirm");

  await deleteOrganizationButton(page).click();
  await expect(confirmInput).toHaveValue("");
  await expect(confirm, "delete should wait for the typed name").toBeDisabled();
  await confirmInput.fill(organizationName);
  await confirm.click();
  await expect(page.getByText("Organization deleted", { exact: true })).toBeVisible();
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
        await expect(organizationSettingsHeading(page)).toBeVisible();
        await expect(settingsLinks(page)).toHaveText([
          "Back",
          "Organization settings",
          "Members",
          "Billing",
          "Company profile",
          "Social accounts",
          "Goals",
          "Messages",
          "Targeting",
          "Signals and keywords",
          "Competitors",
        ]);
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

  test(
    "one Save under name and slug stays disabled until either changes, and a new name alone saves and survives a reload",
    { tag: "@browsers" },
    async ({ apiRequest, page }) => {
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
    },
  );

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
        await expect(slugWarning(page), "another slug should warn about old links").toBeVisible();
        await typeInto(slugInput, slug);
        await expect(slugWarning(page), "the own slug breaks no link").toHaveCount(0);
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

      await expect(organizationSettingsHeading(page)).toBeVisible();
      await expect(nameInput).toHaveValue("Slug Save Organization v2");
      await expect(slugInput).toHaveValue(nextSlug);
      await expect(leaveDialog(page), "the page's own move should not ask").toHaveCount(0);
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

  test("an uploaded logo shows on Organization settings and in the switcher, and removing it brings back the initial", async ({
    apiRequest,
    page,
  }) => {
    const name = "Logo Organization";
    const slug = uniqueSlug("ts-logo");
    const organizationId = await createOrganization(apiRequest, name, slug);
    const upload = page.getByRole("button", { name: "Upload", exact: true });
    const remove = page.getByRole("button", { name: "Remove", exact: true });
    const switcher = organizationSwitcherButton(page, name);

    try {
      await stubR2Storage(page);
      await stubCdnLogos(page);

      await test.step("the owner opens settings of an organization without a logo", async () => {
        await page.goto(routes.organizationSettings(slug));
        await expect(upload).toBeEnabled();
        await expect(remove, "there is no logo to remove yet").toHaveCount(0);
        await expect(switcher.getByText("L", { exact: true })).toBeVisible();
      });

      await test.step("the owner picks a PNG", async () => {
        const chooser = page.waitForEvent("filechooser");
        await upload.click();
        await (
          await chooser
        ).setFiles({ buffer: PNG_1X1, mimeType: "image/png", name: "logo.png" });
        await expect(remove, "a saved logo offers Remove").toBeVisible();
        await expect(page.getByRole("main").locator("img")).toBeVisible();
        await expect(switcher.locator("img")).toBeVisible();
      });

      await test.step("the owner removes it", async () => {
        await remove.click();
        await expect(remove).toHaveCount(0);
        await expect(switcher.getByText("L", { exact: true })).toBeVisible();
        await expect(switcher.locator("img")).toHaveCount(0);
      });
    } finally {
      await deleteOrganizationIfPresent(apiRequest, organizationId);
    }
  });

  test("a refused website stays in its field with the reason, a public one saves, and an unsaved one holds back a new slug", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("ts-website");
    const organizationId = await createOrganization(apiRequest, "Website Organization", slug);
    const website = websiteForm(page).getByLabel("Website", { exact: true });
    const save = websiteForm(page).getByRole("button", { name: "Save", exact: true });
    const saveSlug = nameSlugForm(page).getByRole("button", { name: "Save", exact: true });
    const nextSlug = uniqueSlug("ts-website-next");

    try {
      await seedProductViaApi(apiRequest, organizationId, "finished");

      await test.step("the owner types an address nobody else can open", async () => {
        await page.goto(routes.organizationSettings(slug));
        await expect(website).toHaveValue(`https://${organizationId}.example`);
        await expect(save, "an unchanged website should not be savable").toBeDisabled();
        await website.fill("localhost");
        await save.click();
        await expect(website, "the field should be marked").toHaveAttribute("aria-invalid", "true");
        await expect(website, "a failed save should keep the text").toHaveValue("localhost");
      });

      await test.step("the owner types a public one, and finds it after a reload", async () => {
        await website.fill("other.example");
        await save.click();
        await expect(website).toHaveValue("https://other.example");
        await expect(save, "the saved website should leave nothing to save").toBeDisabled();
        await page.reload();
        await expect(website).toHaveValue("https://other.example");
      });

      await test.step("the owner types another website and a free slug, which has to wait", async () => {
        await website.fill("third.example");
        await typeInto(nameSlugForm(page).getByLabel("Slug"), nextSlug);
        await expect(nameSlugForm(page).getByText(`${nextSlug} is available`)).toBeVisible();
        await expect(nameSlugForm(page).getByRole("alert")).toContainText("Save your website");
        await expect(saveSlug, "the new slug would lose the website").toBeDisabled();
      });

      await test.step("the owner saves the website, then the slug", async () => {
        await save.click();
        await saveSlug.click();
        await expect(page).toHaveURL(new RegExp(`/${nextSlug}/settings$`, "u"));
        await expect(website).toHaveValue("https://third.example");
      });
    } finally {
      await deleteOrganizationIfPresent(apiRequest, organizationId);
    }
  });

  test("a profile written from the website stays unsaved until Save, can be undone, and survives a reload once saved", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("ts-profile");
    const organizationId = await createOrganization(apiRequest, "Profile Organization", slug);
    const description = page.getByLabel("Description and value proposition");
    const save = organizationSaveButton(page);
    const write = page.getByRole("button", { name: "Write it from my website", exact: true });
    const undo = page.getByRole("button", { name: "Undo", exact: true });
    const draft = {
      description: "Reminds late payers, so small studios get paid on time.",
      industry: "Software",
      keyFeatures: ["Overdue reports"],
      socialProof: ["500 studios"],
    };

    try {
      await seedProductViaApi(apiRequest, organizationId, "finished");
      await page.route("**/product/profile-draft", (route) =>
        route.fulfill({
          headers: CORS_HEADERS,
          json: { data: { draft, status: "written" }, success: true },
        }),
      );
      await page.goto(routes.organizationSettings(slug));
      await settingsLinks(page).filter({ hasText: "Company profile" }).click();
      await expect(page.getByRole("heading", { level: 1, name: "Company profile" })).toBeVisible();
      await expect(description).not.toHaveValue("");
      await expect(save, "an unchanged profile should not be savable").toBeDisabled();
      const before = await description.inputValue();

      await test.step("the owner has it written, and takes it back", async () => {
        await write.click();
        await expect(description).toHaveValue(draft.description);
        await expect(page.getByText("Nothing is saved yet", { exact: false })).toBeVisible();
        await undo.click();
        await expect(description).toHaveValue(before);
        await expect(save, "the undone draft should leave nothing to save").toBeDisabled();
      });

      await test.step("the owner has it written again, and leaving asks first", async () => {
        await write.click();
        await expect(description).toHaveValue(draft.description);
        await settingsLinks(page).filter({ hasText: "Goals" }).click();
        await leaveDialog(page).getByRole("button", { name: "Stay", exact: true }).click();
      });

      await test.step("the owner saves it, and finds it after a reload", async () => {
        await save.click();
        await expect(page.getByText("Saved", { exact: true })).toBeVisible();
        await expect(save, "the saved profile should leave nothing to save").toBeDisabled();
        await page.reload();
        await expect(description).toHaveValue(draft.description);
        await expect(page.getByLabel("Edit key feature 1", { exact: true })).toHaveValue(
          "Overdue reports",
        );
      });
    } finally {
      await deleteOrganizationIfPresent(apiRequest, organizationId);
    }
  });

  test("a first targeting starts from a suggestion, stays unsaved until Save, and Back returns to the leads", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("ts-targeting");
    const organizationId = await createOrganization(apiRequest, "Targeting Organization", slug);
    const main = page.getByRole("main");
    const openSection = (name: string) => settingsLinks(page).filter({ hasText: name }).click();
    const pageHeading = (name: string) =>
      page.getByRole("heading", { exact: true, level: 1, name });
    const removeButton = (name: string) =>
      main.getByRole("button", { exact: true, name: `Remove ${name}` });
    const saved = page.getByText("Saved", { exact: true });
    const draft = {
      targetCompanySizes: ["1-10"],
      targetCompanyTypes: [],
      targetIndustries: ["Design"],
      targetLocations: ["Ireland"],
      targetTitles: ["Studio owner"],
    };

    try {
      await seedProductViaApi(apiRequest, organizationId, "finished");
      await page.route("**/product/targeting-draft", (route) =>
        route.fulfill({
          headers: CORS_HEADERS,
          json: { data: { draft, status: "written" }, success: true },
        }),
      );

      await test.step("the owner opens Targeting from the leads, which changes nothing", async () => {
        const before = await productOf(apiRequest, organizationId);
        await page.goto(routes.organizationHome(slug));
        await expectLeadsPage(page);
        await sidebarLinks(page).filter({ hasText: "Settings" }).click();
        await openSection("Targeting");
        await expect(pageHeading("Targeting")).toBeVisible();
        await expect(main.getByText("Anyone can be a lead.", { exact: true })).toBeVisible();
        await expect(organizationSaveButton(page)).toBeDisabled();
        expect(await productOf(apiRequest, organizationId)).toEqual(before);
      });

      await test.step("the owner takes a suggestion, and leaving asks first", async () => {
        await main.getByRole("button", { exact: true, name: "Suggest from my profile" }).click();
        await expect(removeButton("Studio owner")).toBeVisible();
        await expect(main.getByText("New leads have to fit.", { exact: true })).toBeVisible();
        await openSection("Competitors");
        await leaveDialog(page).getByRole("button", { exact: true, name: "Stay" }).click();
        await expect(removeButton("Studio owner")).toBeVisible();
      });

      await test.step("the owner types another title, and saves without adding it", async () => {
        await main.getByLabel("Add job title", { exact: true }).fill("Art director");
        await organizationSaveButton(page).click();
        await expect(saved).toBeVisible();
        await expect(organizationSaveButton(page)).toBeDisabled();
        await expect(productOf(apiRequest, organizationId)).resolves.toMatchObject({
          ...draft,
          targetTitles: ["Studio owner", "Art director"],
          trackedEvents: defaultTrackedEvents,
        });
      });

      await test.step("the owner switches on a buying moment", async () => {
        await openSection("Signals and keywords");
        await expect(pageHeading("Signals and keywords")).toBeVisible();
        const newJob = main.getByRole("switch", { exact: true, name: "New job" });
        await expect(newJob).not.toBeChecked();
        await main.getByText("New job", { exact: true }).click();
        await expect(newJob).toBeChecked();
        await organizationSaveButton(page).click();
        await expect(organizationSaveButton(page)).toBeDisabled();
        await expect(productOf(apiRequest, organizationId)).resolves.toMatchObject({
          trackedEvents: ["job_change", "funding"],
        });
      });

      await test.step("the owner looks at the competitors, and goes back to the leads", async () => {
        await openSection("Competitors");
        await expect(pageHeading("Competitors")).toBeVisible();
        await openSection("Back");
        await expectLeadsPage(page);
      });
    } finally {
      await deleteOrganizationIfPresent(apiRequest, organizationId);
    }
  });

  test("a failed save keeps the typed name, and leaving it asks first, by a link and by Back", async ({
    apiRequest,
    context,
    page,
  }) => {
    const slug = uniqueSlug("ts-unsaved");
    const organizationId = await createOrganization(apiRequest, "Unsaved Organization", slug);
    const nameInput = page.getByLabel("Organization name");
    const members = settingsLinks(page).filter({ hasText: "Members" });
    const stay = leaveDialog(page).getByRole("button", { name: "Stay", exact: true });

    try {
      await test.step("the owner saves a new name without a connection", async () => {
        await page.goto(routes.organizationConnect(slug));
        await sidebarLinks(page).filter({ hasText: "Settings" }).click();
        await expect(nameInput).toHaveValue("Unsaved Organization");
        await typeInto(nameInput, "Unsaved Organization v2");
        await context.setOffline(true);
        await organizationSaveButton(page).click();
        await expect(
          page.getByText("Failed to update the organization", { exact: true }),
        ).toBeVisible();
        await context.setOffline(false);
        await expect(nameInput, "a failed save should keep the name").toHaveValue(
          "Unsaved Organization v2",
        );
      });

      await test.step("the owner opens Members, and stays", async () => {
        await members.click();
        await expect(stay, "Stay should be the default").toBeFocused();
        await stay.click();
        await expect(leaveDialog(page)).toHaveCount(0);
        await expect(nameInput).toHaveValue("Unsaved Organization v2");
      });

      await test.step("the owner goes back, and stays", async () => {
        await page.evaluate(() => window.history.back());
        await stay.click();
        await expect(leaveDialog(page)).toHaveCount(0);
        await expect(nameInput).toHaveValue("Unsaved Organization v2");
      });

      await test.step("the owner opens Members, and leaves", async () => {
        await members.click();
        await leaveDialog(page).getByRole("button", { name: "Leave", exact: true }).click();
        await expect(page.getByRole("heading", { level: 1, name: "Members" })).toBeVisible();
      });

      await test.step("the owner returns to the saved name, and leaves without a question", async () => {
        await settingsLinks(page).filter({ hasText: "Organization settings" }).click();
        await expect(nameInput).toHaveValue("Unsaved Organization");
        await members.click();
        await expect(page.getByRole("heading", { level: 1, name: "Members" })).toBeVisible();
      });
    } finally {
      await deleteOrganizationIfPresent(apiRequest, organizationId);
    }
  });

  test("an organization can be deleted with a strong type-the-name confirmation, also with an unsaved name", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("ts-del");
    const organizationId = await createOrganization(apiRequest, "Deletable Organization", slug);

    try {
      await test.step("the owner leaves a new name unsaved and deletes the organization", async () => {
        await page.goto(routes.organizationSettings(slug));
        await expect(page.getByLabel("Organization name")).toHaveValue("Deletable Organization");
        await typeInto(page.getByLabel("Organization name"), "Deletable Organization v2");
        await confirmDelete(page, "Deletable Organization");
      });

      await expectLeadsPage(page);
      await expect(leaveDialog(page), "a deleted organization has nothing to save").toHaveCount(0);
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

test.describe("Organization settings page (owner who never paid)", () => {
  test("renames, re-addresses and deletes an organization that never paid, which makes room for another", async ({
    browser,
  }) => {
    const tag = subjectTag();
    const founder = await signUpSubject(tag, "Unpaid");
    let context: BrowserContext | undefined;

    try {
      const first = await createSubjectOrganization(founder, tag, { label: "First", noPlan: true });
      const second = await createSubjectOrganization(founder, tag, {
        label: "Second",
        noPlan: true,
      });
      const opened = await openSubjectPage(browser, founder);
      context = opened.context;
      const { page } = opened;
      const nextSlug = uniqueSlug("ts-unpaid");

      await test.step("a third organization is refused, which leads to the second one's settings", async () => {
        await page.goto(routes.onboardingNewOrganization);
        await page.getByRole("button", { name: "I don't have a website", exact: true }).click();
        await page
          .getByRole("alert")
          .filter({ hasText: "in its settings" })
          .getByRole("link", { name: `${second.name} settings`, exact: true })
          .click();
        await expect(page.getByLabel("Organization name")).toHaveValue(second.name);
      });

      await test.step("the owner renames it and changes its slug", async () => {
        await typeInto(page.getByLabel("Organization name"), "Never Paid Organization");
        await typeInto(page.getByLabel("Slug"), nextSlug);
        await expect(slugWarning(page)).toBeVisible();
        await organizationSaveButton(page).click();
        await expect(page).toHaveURL(
          (url) => url.pathname === routes.organizationSettings(nextSlug),
        );
        await expect(page.getByLabel("Organization name")).toHaveValue("Never Paid Organization");
      });

      await test.step("the owner deletes it, and starts another", async () => {
        await confirmDelete(page, "Never Paid Organization");
        await expect
          .poll(async () => (await listOrganizations(founder.apiRequest)).map(({ id }) => id))
          .toEqual([first.id]);
        await page.goto(routes.onboardingNewOrganization);
        await startWithoutWebsite(page);
        expect(await listOrganizations(founder.apiRequest)).toHaveLength(2);
      });
    } finally {
      await context?.close();
      await disposeSubjects([founder]);
    }
  });
});

test.describe("Organization settings page (member)", () => {
  test("a member reads the organization name, slug and website but cannot edit or delete the organization", async ({
    apiRequest,
    browser,
  }) => {
    const slug = uniqueSlug("ts-member");
    const organizationId = await createOrganization(apiRequest, "Member View Organization", slug);
    let mate: Colleague | undefined;
    let mateContext: BrowserContext | undefined;

    try {
      await seedProductViaApi(apiRequest, organizationId, "finished");
      const targeted = await apiRequest.patch(`/api/organizations/${organizationId}/product`, {
        data: { targetTitles: ["Studio owner"] },
      });
      expect(targeted.ok(), `choosing a title failed: ${await targeted.text()}`).toBe(true);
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

        await expect(organizationSettingsHeading(page)).toBeVisible();
        await expect(main.getByText("Member View Organization", { exact: true })).toBeVisible();
        await expect(main.getByText(slug, { exact: true })).toBeVisible();
        await expect(
          main.getByText(`https://${organizationId}.example`, { exact: true }),
        ).toBeVisible();
      });

      await test.step("the member finds nothing to edit or delete", async () => {
        await expect(
          page.getByLabel("Organization name"),
          "a member should get no name field",
        ).toHaveCount(0);
        await expect(page.getByLabel("Slug"), "a member should get no slug field").toHaveCount(0);
        await expect(websiteForm(page), "a member should get no website form").toHaveCount(0);
        await expect(
          main.getByRole("button", { name: "Upload", exact: true }),
          "a member should not be offered a logo upload",
        ).toHaveCount(0);
        await expect(
          main.getByRole("button", { name: "Save", exact: true }),
          "a member should get no Save",
        ).toHaveCount(0);
        await expect(
          deleteOrganizationButton(page),
          "a member should not be offered delete",
        ).toHaveCount(0);
      });

      await test.step("the member reads who Huglead looks for, and can't change it", async () => {
        await settingsLinks(page).filter({ hasText: "Targeting" }).click();
        await expect(page.getByRole("heading", { level: 1, name: "Targeting" })).toBeVisible();
        await expect(main.getByText("Studio owner", { exact: true })).toBeVisible();
        await expect(main.getByLabel("Add job title", { exact: true })).toHaveCount(0);
        await expect(
          main.getByRole("button", { name: "Save", exact: true }),
          "a member should get no Save",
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

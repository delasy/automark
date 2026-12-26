import {
  defaultTrackedEvents,
  e2e,
  errors,
  httpStatus,
  MCP_URL,
  routes,
  SETUP_GUIDE_URL,
  time,
} from "@huglead/shared/constants";
import {
  BillingResponseSchema,
  OrganizationListResponseSchema,
  type BillingAddressDto,
  type OrganizationDto,
} from "@huglead/shared/dtos";
import {
  request,
  type APIRequestContext,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { apiBaseUrl, expect, test, webOrigin } from "./fixtures";
import { expectInAppConnectPage } from "./support/connect-page";
import { CORS_HEADERS } from "./support/cors";
import { expectLeadsPage, seedLeadsViaApi } from "./support/leads-page";
import { latestEmailLink } from "./support/mail-outbox";
import {
  answerPreviewStart,
  chooseGoals,
  companiesHeading,
  competitorsHeading,
  confirmReview,
  continueFromTitles,
  continueOnboarding,
  describeCompany,
  expectOnboardingStep,
  fillInCustomerYourself,
  goalsHeading,
  openTitlesYourself,
  refusePreview,
  reviewHeading,
  startWithoutWebsite,
  titlesHeading,
  TYPED_COMPANY,
  websiteHeading,
} from "./support/onboarding";
import { expectSavedStep, productOf, seedProductViaApi } from "./support/organization-product";
import {
  refuseCheckout,
  seedOrganizationSubscriptionViaApi,
  seedPlanActivationPending,
} from "./support/organization-subscription";
import {
  organizationSettingsGear,
  organizationSettingsHeading,
  organizationSwitcherButton,
  organizationSwitcherRow,
  settingsLinks,
  sidebarLinks,
} from "./support/sidebar";
import { acceptAndCreate, enterEmailStep, enterProfileStep, uniqueEmail } from "./support/signup";
import {
  createSubjectOrganization,
  disposeSubjects,
  openSubjectPage,
  signUpSubject,
  subjectTag,
  type Subject,
} from "./support/subject";

type SavedAddress = Omit<BillingAddressDto, "id" | "updatedAt">;

const ADDRESS: SavedAddress = {
  city: "San Francisco",
  country: "US",
  line1: "500 Terry A Francois Blvd",
  line2: null,
  name: "Onboarding Owner",
  postalCode: "94158",
  state: "CA",
};

const TYPED_TITLES = [
  "Operations manager for a growing group of family cafes",
  "Head of brand partnerships",
] as const;
const DEFAULT_SLUG = /^org-[0-9a-f]{8}$/u;
const CHECKOUT_REFUSED = /^Checkout is unavailable right now\./u;
const CHECKOUT_NOT_CONFIGURED = /^Checkout isn't available right now\./u;
const STILL_PROCESSING = /^Your last payment is still being processed\./u;
const CONFIRMATION_DELAYED = /^This is taking longer than usual\./u;
const ACCOUNT_CHECKOUT = `${routes.onboarding}?next=${encodeURIComponent(routes.account)}`;

function addressHeading(page: Page): Locator {
  return page.getByRole("heading", { name: "Billing address", exact: true });
}

function paymentHeading(page: Page): Locator {
  return page.getByRole("heading", { name: "Pay $99 a month", exact: true });
}

function confirmingHeading(page: Page): Locator {
  return page.getByRole("heading", { name: "Confirming your payment…", exact: true });
}

function tryAgain(page: Page): Locator {
  return page.getByRole("button", { name: "Try again", exact: true });
}

function removeButton(page: Page, value: string): Locator {
  return page.getByRole("button", { name: `Remove ${value}`, exact: true });
}

function finishSetup(page: Page): Locator {
  return page.getByRole("link", { name: "Finish setup", exact: true });
}

function handToAgent(page: Page): Locator {
  return page.getByRole("button", { name: "Let your AI agent do it", exact: true });
}

async function expectSetupOf(page: Page, organizationId: string): Promise<void> {
  await expectOnboardingStep(page, organizationId, "website");
  await expect(websiteHeading(page)).toBeVisible();
}

async function listOrganizations(
  apiRequest: APIRequestContext,
): Promise<ReadonlyArray<OrganizationDto>> {
  const response = await apiRequest.get("/api/organizations");
  expect(response.ok(), `listing organizations failed: ${await response.text()}`).toBe(true);

  return OrganizationListResponseSchema.parse(await response.json()).data;
}

async function onlyOrganization(apiRequest: APIRequestContext): Promise<OrganizationDto> {
  const [organization, ...others] = await listOrganizations(apiRequest);
  expect(others, "the account should have one organization").toEqual([]);

  if (organization === undefined) {
    throw new Error("the account has no organization");
  }

  return organization;
}

async function founderApi(context: BrowserContext): Promise<APIRequestContext> {
  return request.newContext({
    baseURL: apiBaseUrl,
    extraHTTPHeaders: { Origin: webOrigin },
    storageState: await context.storageState(),
  });
}

async function saveAddressViaApi(
  apiRequest: APIRequestContext,
  organizationId: string,
): Promise<void> {
  const saved = await apiRequest.put(`/api/organizations/${organizationId}/billing/address`, {
    data: ADDRESS,
  });
  expect(saved.ok(), `saving the address failed: ${await saved.text()}`).toBe(true);
}

async function submitAddress(page: Page): Promise<void> {
  const nameField = page.getByLabel("Name or company");
  await expect(nameField).toHaveValue("");
  await nameField.fill(ADDRESS.name);
  await page.getByLabel("Address line 1").fill(ADDRESS.line1);
  await page.getByLabel("City").fill(ADDRESS.city);
  await page.getByLabel("Postal code").fill(ADDRESS.postalCode);
  await page.getByLabel("Country").click();
  await page.getByPlaceholder("Search countries…").fill("United States");
  await page.getByRole("option", { name: "United States", exact: true }).click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
}

async function stubCheckoutStart(page: Page): Promise<void> {
  await page.route("**/api/organizations/*/subscription/checkout", (route) =>
    route.fulfill({
      status: httpStatus.OK,
      contentType: "application/json",
      body: JSON.stringify({ success: true, data: { transactionId: "txn_onboarding_e2e" } }),
    }),
  );
}

test.describe("Paying for a new account (throwaway founder)", () => {
  let founder: Subject;
  let context: BrowserContext;
  let page: Page;

  test.beforeEach(async ({ browser }) => {
    founder = await signUpSubject(subjectTag(), "Founder", {
      user: e2e.ONBOARDING_TEST_USER,
    });
    ({ context, page } = await openSubjectPage(browser, founder));
    await refusePreview(page);
  });

  test.afterEach(async () => {
    await context.close();
    await disposeSubjects([founder]);
  });

  test("goes from the first sign-in without a website to payment and Leads, then follows the subscription", async () => {
    await test.step("open the app, and land on the website with nothing to name", async () => {
      await page.goto(routes.dashboard);
      await expect(websiteHeading(page)).toBeVisible();
      await expect(page).toHaveURL((url) => url.pathname === routes.onboarding);
      await expect(page.getByLabel("Organization name")).toHaveCount(0);
      await expect(page.getByLabel("Slug")).toHaveCount(0);
      await expect(page.getByRole("button", { name: /Logged in as/u })).toContainText(
        founder.email,
      );
    });

    const organization = await onlyOrganization(founder.apiRequest);
    expect(organization.name).toBe(`${founder.name}'s organization`);
    expect(organization.slug).toMatch(DEFAULT_SLUG);

    await test.step("open Connect in the app before paying, then go back to the setup", async () => {
      await page.goto(routes.connect);
      await expectInAppConnectPage(page);
      await finishSetup(page).click();
      await expect(websiteHeading(page)).toBeVisible();
    });

    await test.step("before paying, Organization settings opens too, and every other page leads to the setup", async () => {
      await page.goto(routes.organizationSettings(organization.slug));
      await expect(organizationSettingsHeading(page)).toBeVisible();

      for (const path of [
        routes.organizationHome(organization.slug),
        routes.organizationMembers(organization.slug),
        routes.organizationBilling(organization.slug),
      ]) {
        await page.goto(path);
        await expectSetupOf(page, organization.id);
      }
    });

    await test.step("describe the company by hand, and fill in the ideal customer without help", async () => {
      await startWithoutWebsite(page);
      await describeCompany(page);
      await chooseGoals(page);
      await openTitlesYourself(page);
    });

    await test.step("continue with one click while a typed title still has to move to a new row", async () => {
      const [firstTitle, lastTitle] = TYPED_TITLES;
      await page.getByLabel("Add job title", { exact: true }).fill(`${firstTitle}, ${lastTitle}`);
      await expect(removeButton(page, firstTitle)).toBeVisible();
      await expect(removeButton(page, lastTitle)).toHaveCount(0);
      await continueOnboarding(page);
      await expect(companiesHeading(page)).toBeVisible();
      await expect(productOf(founder.apiRequest, organization.id)).resolves.toMatchObject({
        targetTitles: TYPED_TITLES,
      });
    });

    await test.step("go back to the goals, and continue without the help that was turned down", async () => {
      const starts: string[] = [];
      page.on("request", (request) => {
        if (request.method() === "POST" && request.url().endsWith("/product/customer")) {
          starts.push(request.url());
        }
      });

      for (const heading of [titlesHeading(page), goalsHeading(page)]) {
        await page.getByRole("button", { name: "Back", exact: true }).click();
        await expect(heading).toBeVisible();
      }

      await continueOnboarding(page);
      await expect(titlesHeading(page)).toBeVisible();
      await expect(removeButton(page, TYPED_TITLES[1])).toBeVisible();
      expect(starts, "nothing should start by itself").toEqual([]);
    });

    const named =
      await test.step("continue to the address, which names the organization", async () => {
        await continueFromTitles(page);
        await expect(addressHeading(page)).toBeVisible();
        await expect(page.getByText(`For ${TYPED_COMPANY.name}.`)).toBeVisible();
        await expect(page.getByRole("note")).toContainText("starts looking once you subscribe");
        const renamed = await onlyOrganization(founder.apiRequest);
        expect(renamed.name).toBe(TYPED_COMPANY.name);
        return renamed;
      });

    await test.step("save the address, and hear that checkout can't open", async () => {
      await submitAddress(page);
      await expect(paymentHeading(page)).toBeVisible();
      await expect(page.getByText(ADDRESS.line1, { exact: true })).toBeVisible();
      await expect(page.getByText(CHECKOUT_REFUSED)).toBeVisible();
    });

    await test.step("try again, and stay with the same organization", async () => {
      const checkoutStarted = page.waitForRequest(
        (request) =>
          request.method() === "POST" && request.url().endsWith("/subscription/checkout"),
      );
      await tryAgain(page).click();
      expect((await checkoutStarted).postData(), "checkout should take no choices").toBeNull();
      await expect(page.getByText(CHECKOUT_REFUSED)).toBeVisible();
      expect((await onlyOrganization(founder.apiRequest)).id).toBe(organization.id);
    });

    await test.step("pay, wait for the confirmation, and land on Leads", async () => {
      await seedPlanActivationPending(page, organization.id);
      await page.reload();
      await expect(confirmingHeading(page)).toBeVisible();

      await seedOrganizationSubscriptionViaApi(founder.apiRequest, organization.id, {
        status: "active",
      });
      await expectLeadsPage(page);
    });

    await test.step("open the app and its checkout again, both on Leads", async () => {
      for (const entry of [routes.dashboard, routes.onboarding]) {
        await page.goto(entry);
        await expectLeadsPage(page);
      }
    });

    await test.step("once the subscription is over, both lead to billing", async () => {
      for (const [entry, status] of [
        [routes.dashboard, "canceled"],
        [routes.onboarding, "paused"],
      ] as const) {
        await seedOrganizationSubscriptionViaApi(founder.apiRequest, organization.id, { status });
        await page.goto(entry);
        await expect(page, `${status} should lead to billing`).toHaveURL(
          (url) => url.pathname === routes.organizationBilling(named.slug),
        );
      }
    });
  });

  test("says when the account can't be prepared, and Try again continues with one organization", async () => {
    const ensurePath = "**/api/organizations/ensure";
    await page.route(ensurePath, (route) => route.abort());

    await page.goto(routes.onboarding);
    await expect(
      page.getByRole("heading", { name: "We couldn't prepare your account", exact: true }),
    ).toBeVisible();
    expect(await listOrganizations(founder.apiRequest)).toEqual([]);

    await page.unroute(ensurePath);
    await tryAgain(page).click();
    await expect(websiteHeading(page)).toBeVisible();
    await onlyOrganization(founder.apiRequest);
  });

  test(
    "shows the website being analyzed, fills in the profile from it, and keeps the person's place",
    { tag: "@browsers" },
    async () => {
      await page.goto(routes.onboarding);
      await expect(websiteHeading(page)).toBeVisible();
      const organization = await onlyOrganization(founder.apiRequest);
      const nameField = page.getByLabel("Company name", { exact: true });

      await test.step("someone who had saved an address in the old checkout starts with the website too", async () => {
        await saveAddressViaApi(founder.apiRequest, organization.id);
        await page.goto(`${routes.onboarding}?organization=${organization.id}`);
        await expectSetupOf(page, organization.id);
      });

      await test.step("reload during the analysis, wait, and get the profile", async () => {
        await seedProductViaApi(founder.apiRequest, organization.id, "analyzing");
        await page.clock.install();
        await page.reload();
        const status = page.getByRole("status").filter({ hasText: "Analyzing" });
        await expect(status).toBeVisible();
        await expect(status).not.toContainText("longer than usual");
        await page.clock.fastForward(time.THIRTY_SECONDS);
        await expect(status).toContainText("longer than usual");

        await seedProductViaApi(founder.apiRequest, organization.id, "analyzed");
        await page.clock.fastForward(time.THIRTY_SECONDS);
        await expect(nameField).toHaveValue("Seeded product");
        await expectOnboardingStep(page, organization.id, "profile");
      });

      await test.step("change it, save it, and find it again after Back and a reload", async () => {
        await nameField.fill("Edited product");
        await continueOnboarding(page);
        await expect(goalsHeading(page)).toBeFocused();
        await expectSavedStep(founder.apiRequest, organization.id, "goals");

        await page.goBack();
        await expect(nameField).toHaveValue("Edited product");
        await expectSavedStep(founder.apiRequest, organization.id, "profile");
        await page.reload();
        await expect(nameField).toHaveValue("Edited product");
        await continueOnboarding(page);
      });

      await test.step("choose goals, and pass the address that was already saved", async () => {
        await chooseGoals(page);
        await fillInCustomerYourself(page);
        await expect(paymentHeading(page)).toBeVisible();
        await expect(productOf(founder.apiRequest, organization.id)).resolves.toMatchObject({
          campaignGoal: "meetings",
          name: "Edited product",
          tone: "direct",
        });
      });
    },
  );

  test("goes from the goals to the payment with Continue alone, and changes the choices on the way back", async () => {
    await page.goto(routes.onboarding);
    await expect(websiteHeading(page)).toBeVisible();
    const organization = await onlyOrganization(founder.apiRequest);
    const productPath = `/api/organizations/${organization.id}/product`;
    const idea = "send a polite reminder";
    await saveAddressViaApi(founder.apiRequest, organization.id);
    await seedProductViaApi(founder.apiRequest, organization.id, "analyzed");

    await page.route(`**${productPath}/customer`, async (route) => {
      await seedProductViaApi(founder.apiRequest, organization.id, "targeted");
      const product = await productOf(founder.apiRequest, organization.id);
      await route.fulfill({
        headers: CORS_HEADERS,
        json: { data: { product, status: "started" }, success: true },
      });
    });
    await page.route(`**${productPath}/keyword-suggestions`, async (route) => {
      const product = await productOf(founder.apiRequest, organization.id);
      const keywordSuggestions = [...(product?.keywordSuggestions ?? []), idea];
      await route.fulfill({
        headers: CORS_HEADERS,
        json: {
          data: { added: 1, product: { ...product, keywordSuggestions }, status: "found" },
          success: true,
        },
      });
    });

    await test.step("choose the goals, and get to the payment without typing", async () => {
      await page.reload();
      await continueOnboarding(page);
      await expect(page.getByLabel("Company name", { exact: true })).toHaveValue("Seeded product");
      await continueOnboarding(page);
      await chooseGoals(page);
      await expect(removeButton(page, "Studio owner")).toBeVisible();
      await continueFromTitles(page);
      await expect(paymentHeading(page)).toBeVisible();
      await expect(productOf(founder.apiRequest, organization.id)).resolves.toMatchObject({
        competitors: [{ name: "Seeded rival" }],
        keywords: ["clients pay late", "unpaid invoices"],
        targetTitles: ["Studio owner", "Creative director"],
        trackedEvents: defaultTrackedEvents,
      });
    });

    await test.step("go back, and add competitors although the search doesn't work", async () => {
      const searches: (string | null)[] = [];
      await page.route(`**/api/organizations/${organization.id}/companies?*`, async (route) => {
        searches.push(new URL(route.request().url()).searchParams.get("query"));
        await route.fulfill(
          searches.length === 1
            ? {
                headers: CORS_HEADERS,
                json: { data: { reason: "limit_reached", status: "refused" }, success: true },
              }
            : {
                headers: CORS_HEADERS,
                json: { error: errors.TOO_MANY_REQUESTS, success: false },
                status: httpStatus.TOO_MANY_REQUESTS,
              },
        );
      });

      for (const heading of [addressHeading(page), reviewHeading(page), competitorsHeading(page)]) {
        await page.getByRole("button", { name: "Back", exact: true }).click();
        await expect(heading).toBeVisible();
      }

      const field = page.getByRole("combobox", { name: "Company name, website or LinkedIn page" });
      await field.fill("Initech, Inc.");
      await expect(page.getByRole("status").filter({ hasText: "search limit" })).toBeAttached();
      await page.getByRole("option", { name: 'Add "Initech, Inc."', exact: true }).click();
      await field.fill("Hooli Print");
      await expect(page.getByRole("status").filter({ hasText: "isn't working" })).toBeAttached();
      await field.press("Enter");
      await field.fill("https://www.globex.example/about");
      await field.press("Enter");
      await field.fill("linkedin.com/company/vandelay-imports/");
      await field.press("Enter");
      await expect(removeButton(page, "vandelay imports")).toBeVisible();
      await continueOnboarding(page);
      await expect(reviewHeading(page)).toBeVisible();
      expect(searches).toEqual(["initech, inc.", "hooli print"]);
    });

    await test.step("reload, change two rows of the review, and get back to the payment", async () => {
      await expectSavedStep(founder.apiRequest, organization.id, "review");
      await page.reload();
      await page.getByRole("button", { name: /^Competitors/u }).click();
      await removeButton(page, "Seeded rival").click();
      await page.getByRole("button", { name: /^Keywords/u }).click();
      await page.getByRole("button", { name: "Suggest more", exact: true }).click();
      await page.getByRole("button", { name: `Add ${idea}`, exact: true }).click();
      await confirmReview(page);
      await expect(paymentHeading(page)).toBeVisible();

      const competitor = { domain: null, linkedinUrl: null, xHandle: null };
      await expect(productOf(founder.apiRequest, organization.id)).resolves.toMatchObject({
        competitors: [
          { ...competitor, name: "Initech, Inc." },
          { ...competitor, name: "Hooli Print" },
          { ...competitor, domain: "globex.example", name: "globex.example" },
          {
            ...competitor,
            linkedinUrl: "https://linkedin.com/company/vandelay-imports",
            name: "vandelay imports",
          },
        ],
        keywords: ["clients pay late", "unpaid invoices", idea],
        targetTitles: ["Studio owner", "Creative director"],
      });
    });
  });

  test("sees the first leads before paying, rejects one, and takes it back", async () => {
    await page.goto(routes.onboarding);
    await expect(websiteHeading(page)).toBeVisible();
    const organization = await onlyOrganization(founder.apiRequest);
    await seedProductViaApi(founder.apiRequest, organization.id, "targeted");
    let starts = 0;
    await answerPreviewStart(page, async () => {
      starts += 1;

      if (starts === 1) {
        return null;
      }

      await seedProductViaApi(founder.apiRequest, organization.id, "previewing");
      return { status: "started" };
    });
    const searchingHeading = page.getByRole("heading", {
      name: "Looking for your first leads",
      exact: true,
    });
    const row = page.getByRole("listitem").filter({ hasText: "Robin Vale" });
    const reason = row.getByRole("button", { name: "Not the right role", exact: true });

    await test.step("confirm who to look for, again after no connection, and reload meanwhile", async () => {
      await page.goto(routes.onboarding);
      await continueFromTitles(page);
      await expect(addressHeading(page)).toBeVisible();
      await expect(page.getByRole("note")).toContainText("We can't show you leads");
      await page.getByRole("button", { name: "Back", exact: true }).click();
      await confirmReview(page);
      await expect(searchingHeading).toBeVisible();
      await expectOnboardingStep(page, organization.id, "leads");
      await page.reload();
      await expect(searchingHeading).toBeVisible();
    });

    await test.step("the leads show up by themselves", async () => {
      await seedLeadsViaApi(founder.apiRequest, organization.id);
      await expect(page.getByRole("listitem").filter({ hasText: "Sam Hollis" })).toBeVisible();
      await expect(page.getByText("We're still looking.")).toBeVisible();
      await seedProductViaApi(founder.apiRequest, organization.id, "previewed");
      await expect(page.getByText("Subscribe to get a message")).toBeVisible();
    });

    await test.step("reject one with a reason, find it after a reload, and take it back", async () => {
      await row.getByRole("button", { name: /^Reject/u }).click();
      await reason.click();
      await expect(reason).toHaveAttribute("aria-pressed", "true");
      await page.reload();
      await expect(reason).toHaveAttribute("aria-pressed", "true");
      await row.getByRole("button", { name: "Undo", exact: true }).click();
      await expect(row.getByRole("button", { name: /^Reject/u })).toBeVisible();
    });

    await test.step("go on to the payment, and back over the leads to the review", async () => {
      await page.getByRole("button", { name: "Continue to payment", exact: true }).click();
      await expect(addressHeading(page)).toBeVisible();
      await expect(page.getByRole("note")).toHaveCount(0);

      for (const target of [row, reviewHeading(page)]) {
        await page.getByRole("button", { name: "Back", exact: true }).click();
        await expect(target).toBeVisible();
      }

      await page.getByRole("button", { name: "Confirm and continue", exact: true }).click();
      await expect(row).toBeVisible();
      expect(starts, "one press should start one preview").toBe(2);
    });
  });

  test("hands the setup to an AI agent, and follows it to the leads without losing an edit", async () => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto(routes.onboarding);
    await expect(websiteHeading(page)).toBeVisible();
    const organization = await onlyOrganization(founder.apiRequest);
    const nameField = page.getByLabel("Company name", { exact: true });

    await test.step("copy the prompt, whose guide anyone can read", async () => {
      await handToAgent(page).click();
      await expect(
        page.getByRole("heading", { name: "Hand the setup to your AI agent", exact: true }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Copy prompt" }).click();
      await expect(page.getByRole("status").filter({ hasText: "Copied" })).toHaveCount(1);
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
        `Set up Huglead for me: read ${SETUP_GUIDE_URL} and follow it.`,
      );

      const guest = await request.newContext({ baseURL: webOrigin });
      const guide = await guest.get(new URL(SETUP_GUIDE_URL).pathname);
      expect(guide.headers()["content-type"]).toContain("text/markdown");
      expect(await guide.text()).toContain(MCP_URL);
      await guest.dispose();
    });

    await test.step("change my mind and back", async () => {
      await page.getByRole("button", { name: "Do it here instead", exact: true }).click();
      await expect(page.getByLabel("Website", { exact: true })).toBeVisible();
      await handToAgent(page).click();
    });

    await test.step("the page shows the agent's analysis, then the profile", async () => {
      await seedProductViaApi(founder.apiRequest, organization.id, "analyzing");
      await expect(page.getByRole("status").filter({ hasText: "Analyzing" })).toBeVisible();
      await seedProductViaApi(founder.apiRequest, organization.id, "analyzed");
      await expect(nameField).toHaveValue("Seeded product");
    });

    await test.step("type while the agent moves on, and find it again on the way back", async () => {
      await nameField.fill("Edited product");
      await seedProductViaApi(founder.apiRequest, organization.id, "targeted");
      await expect(titlesHeading(page)).toBeVisible();
      await expectOnboardingStep(page, organization.id, "titles");
      await expect(page.getByText("what you changed isn't saved yet")).toBeVisible();
      await page.goBack();
      await expect(nameField).toHaveValue("Edited product");
    });

    await test.step("the agent starts the search, and the leads open", async () => {
      await seedLeadsViaApi(founder.apiRequest, organization.id);
      await seedProductViaApi(founder.apiRequest, organization.id, "previewed");
      await expect(page.getByRole("listitem").filter({ hasText: "Robin Vale" })).toBeVisible();
      await expectOnboardingStep(page, organization.id, "leads");
    });
  });

  test("hands a second company to an AI agent, which gets told which one it is", async () => {
    const first = await createSubjectOrganization(founder, founder.tag, { label: "First" });
    await page.goto(routes.onboardingNewOrganization);
    await handToAgent(page).click();
    await expect(page.getByText("Set up Untitled (org-")).toBeVisible();

    const organizations = await listOrganizations(founder.apiRequest);
    const started = organizations.find(({ id }) => id !== first.id);
    await expect(
      page.getByText(
        `Set up Untitled (${started?.slug}) on Huglead for me: read ${SETUP_GUIDE_URL} and follow it.`,
        { exact: true },
      ),
    ).toBeVisible();
    await expectOnboardingStep(page, started?.id ?? "", "website");
    expect(organizations).toHaveLength(2);
  });

  test("analyzes a typed website once, and Back offers to continue with its profile", async () => {
    await page.goto(routes.onboarding);
    await expect(websiteHeading(page)).toBeVisible();
    const organization = await onlyOrganization(founder.apiRequest);
    const nameField = page.getByLabel("Company name", { exact: true });
    const websiteField = page.getByLabel("Website", { exact: true });
    const analyses: string[] = [];
    const analysisPath = `/api/organizations/${organization.id}/product/analysis`;
    await page.route(`**${analysisPath}`, async (route) => {
      analyses.push(route.request().url());
      await seedProductViaApi(founder.apiRequest, organization.id, "analyzing");
      const product = await productOf(founder.apiRequest, organization.id);
      await route.fulfill({
        headers: CORS_HEADERS,
        json: { data: { product, status: "started" }, success: true },
      });
    });

    await expect(websiteField).toHaveValue("");
    await websiteField.fill(`${organization.id}.example`);
    const started = page.waitForResponse((response) => response.url().endsWith(analysisPath));
    await page.getByRole("button", { name: "Analyze", exact: true }).click();
    await started;
    await expect(page.getByRole("status").filter({ hasText: "Analyzing" })).toBeVisible();
    await seedProductViaApi(founder.apiRequest, organization.id, "analyzed");
    await expect(nameField).toHaveValue("Seeded product");

    await page.goBack();
    await expect(websiteField).toHaveValue(`https://${organization.id}.example`);
    await continueOnboarding(page);
    await expect(nameField).toHaveValue("Seeded product");
    expect(analyses).toHaveLength(1);
  });

  test("leaves the form open when a website is refused or could not be read", async () => {
    const profileHeading = page.getByRole("heading", {
      name: "Describe your company",
      exact: true,
    });
    await page.goto(routes.onboarding);
    await expect(websiteHeading(page)).toBeVisible();
    const organization = await onlyOrganization(founder.apiRequest);

    await test.step("an analysis that ends without a profile says so above the form", async () => {
      await seedProductViaApi(founder.apiRequest, organization.id, "analyzing");
      await page.goto(routes.onboarding);
      await expect(page.getByRole("status").filter({ hasText: "Analyzing" })).toBeVisible();
      await seedProductViaApi(founder.apiRequest, organization.id, "failed");
      await expect(profileHeading).toBeVisible();
      await expect(
        page.getByRole("alert").filter({ hasText: "couldn't write a profile" }),
      ).toBeVisible();
    });

    await test.step("an analysis that failed while the page was closed says so on the first step", async () => {
      await page.goto(routes.account);
      await seedProductViaApi(founder.apiRequest, organization.id, "failed");
      await page.goto(routes.onboarding);
      const issue = page.getByRole("alert").filter({ hasText: "didn't get a profile" });
      await expect(issue).toBeVisible();
      await issue.getByRole("button", { name: "Fill it in", exact: true }).click();
      await expect(profileHeading).toBeVisible();
    });

    await test.step("go back, type an address nobody else can open, and get to the form again", async () => {
      await page.getByRole("button", { name: "Back", exact: true }).click();
      const websiteField = page.getByLabel("Website", { exact: true });
      await expect(websiteField).toHaveValue(`https://${organization.id}.example`);
      await websiteField.fill("localhost");
      await page.getByRole("button", { name: "Analyze", exact: true }).click();
      const refusal = page.getByRole("alert").filter({ hasText: "isn't a public website" });
      await expect(refusal).toBeVisible();
      await refusal.getByRole("button", { name: "Fill it in", exact: true }).click();
      await expect(profileHeading).toBeVisible();
    });
  });

  test("starts another organization from the switcher, and leaves the first one alone", async () => {
    const first = await createSubjectOrganization(founder, founder.tag, { label: "First" });
    await seedProductViaApi(founder.apiRequest, first.id, "finished");
    const firstProduct = await productOf(founder.apiRequest, first.id);
    const newHeading = page.getByRole("heading", { name: "Start a new organization", exact: true });

    await test.step("open the first step, which creates nothing", async () => {
      await page.goto(routes.organizationHome(first.slug));
      await organizationSwitcherButton(page, first.name).click();
      await page.getByRole("link", { name: "New organization", exact: true }).click();
      await expect(newHeading).toBeVisible();
      expect(await listOrganizations(founder.apiRequest)).toHaveLength(1);
    });

    await test.step("send it, and describe the new one", async () => {
      await startWithoutWebsite(page);
      const organizations = await listOrganizations(founder.apiRequest);
      const started = organizations.find(({ id }) => id !== first.id);
      expect(organizations).toHaveLength(2);
      await expectOnboardingStep(page, started?.id ?? "", "profile");
      await describeCompany(page);
      await expect(goalsHeading(page)).toBeVisible();
    });

    await test.step("the first one is as it was, and still opens first", async () => {
      expect(await productOf(founder.apiRequest, first.id)).toEqual(firstProduct);
      await page.goto(routes.dashboard);
      await expect(page).toHaveURL((url) => url.pathname === routes.organizationHome(first.slug));
    });

    await test.step("a third one has to wait until the others are paid for", async () => {
      await createSubjectOrganization(founder, founder.tag, { label: "Second", noPlan: true });
      await page.goto(routes.onboardingNewOrganization);
      await expect(newHeading).toBeVisible();
      await page.getByRole("button", { name: "I don't have a website", exact: true }).click();
      await expect(
        page.getByRole("alert").filter({ hasText: "can't start another organization" }),
      ).toBeVisible();
      expect(await listOrganizations(founder.apiRequest)).toHaveLength(3);
    });
  });

  test("opens checkout for a finished product and a saved address, and Back and Edit return to it", async () => {
    const organization = await createSubjectOrganization(founder, founder.tag, { noPlan: true });
    await seedProductViaApi(founder.apiRequest, organization.id, "finished");
    await saveAddressViaApi(founder.apiRequest, organization.id);
    await stubCheckoutStart(page);
    const newLine = "1 Changed Street";

    await test.step("open checkout, and skip the address step", async () => {
      await page.goto(routes.onboarding);
      await expect(paymentHeading(page)).toBeVisible();

      const payment = page.getByRole("group", { name: "Payment details", exact: true });
      await expect(
        payment.locator("iframe").or(payment.getByText(CHECKOUT_NOT_CONFIGURED)),
      ).toBeVisible();
    });

    await test.step("go back, change the address and continue", async () => {
      await page.getByRole("button", { name: "Back", exact: true }).click();
      const line1 = page.getByLabel("Address line 1");
      await expect(line1).toHaveValue(ADDRESS.line1);
      await line1.fill(newLine);
      await page.getByRole("button", { name: "Continue", exact: true }).click();
      await expect(page.getByText(newLine, { exact: true })).toBeVisible();
    });

    const billing = await founder.apiRequest.get(`/api/organizations/${organization.id}/billing`);
    expect(BillingResponseSchema.parse(await billing.json()).data.address).toMatchObject({
      ...ADDRESS,
      line1: newLine,
    });

    await test.step("edit from the payment step", async () => {
      await page.getByRole("button", { name: "Edit", exact: true }).click();
      await expect(addressHeading(page)).toBeVisible();
    });
  });

  test("offers support and no second payment once confirming outlasts two minutes", async () => {
    const organization = await createSubjectOrganization(founder, founder.tag, { noPlan: true });
    await saveAddressViaApi(founder.apiRequest, organization.id);
    await page.clock.install();
    await seedPlanActivationPending(page, organization.id);

    await page.goto(routes.onboarding);
    await expect(confirmingHeading(page)).toBeVisible();
    await expect(page.getByText(CONFIRMATION_DELAYED)).toHaveCount(0);

    await page.clock.fastForward(time.TWO_MINUTES);
    await expect(page.getByText(CONFIRMATION_DELAYED)).toBeVisible();
    await expect(page.getByRole("group", { name: "Payment details" })).toHaveCount(0);
    await expect(tryAgain(page)).toHaveCount(0);

    await test.step("it still checks, and continues once the payment is confirmed", async () => {
      await seedOrganizationSubscriptionViaApi(founder.apiRequest, organization.id, {
        status: "active",
      });
      await page.clock.fastForward(time.TWO_MINUTES);
      await expectLeadsPage(page);
    });
  });

  test("waits for the confirmation instead of opening checkout after a payment in another browser", async () => {
    const organization = await createSubjectOrganization(founder, founder.tag, { noPlan: true });
    await seedProductViaApi(founder.apiRequest, organization.id, "finished");
    await saveAddressViaApi(founder.apiRequest, organization.id);
    await refuseCheckout(page, organization.id, errors.SUBSCRIPTION_CONFIRMING);

    await page.goto(routes.onboarding);

    await expect(confirmingHeading(page)).toBeVisible();
    await expect(tryAgain(page)).toHaveCount(0);
  });

  test("says an earlier payment is still being processed, and opens checkout again once it failed", async () => {
    const organization = await createSubjectOrganization(founder, founder.tag, { noPlan: true });
    const processing = page.getByRole("alert").filter({ hasText: STILL_PROCESSING });
    await seedProductViaApi(founder.apiRequest, organization.id, "finished");
    await saveAddressViaApi(founder.apiRequest, organization.id);
    await refuseCheckout(page, organization.id, errors.PAYMENT_IN_PROGRESS);

    await test.step("open checkout, and reload, while the payment is in progress", async () => {
      await page.goto(routes.onboarding);
      await expect(processing).toBeVisible();
      await expect(processing).not.toContainText("Nothing has been charged");

      await page.reload();
      await expect(processing, "nothing should be left waiting for a payment").toBeVisible();
      await expect(confirmingHeading(page)).toHaveCount(0);
    });

    await test.step("try again once the payment failed", async () => {
      await stubCheckoutStart(page);
      await tryAgain(page).click();
      await expect(processing).toHaveCount(0);
      await expect(page.getByRole("group", { name: "Payment details", exact: true })).toBeVisible();
    });
  });

  test("switches between two organizations, where an unpaid one opens Connect or its own checkout", async () => {
    const paid = await createSubjectOrganization(founder, founder.tag, { label: "Paid" });

    await test.step("with one organization, its settings open from the switcher and its members from there", async () => {
      await page.goto(routes.account);
      await expect(sidebarLinks(page)).toHaveText(["Leads", "Connect", "Settings"]);
      await organizationSwitcherButton(page, paid.name).click();
      await expect(organizationSwitcherRow(page, paid.name)).toHaveAttribute(
        "aria-current",
        "true",
      );
      await organizationSettingsGear(page, paid.name).click();
      await expect(organizationSettingsHeading(page)).toBeVisible();

      await settingsLinks(page).filter({ hasText: "Members" }).click();
      await expect(page.getByRole("heading", { level: 1, name: "Members" })).toBeVisible();
    });

    const unpaid = await createSubjectOrganization(founder, founder.tag, {
      label: "Unpaid",
      noPlan: true,
    });

    await test.step("with two, pick the unpaid one, pay for that one, and go back from its checkout", async () => {
      await page.goto(routes.organizationHome(paid.slug));
      await organizationSwitcherButton(page, paid.name).click();
      await expect(organizationSwitcherRow(page, paid.name)).toHaveAttribute(
        "aria-current",
        "true",
      );
      await expect(organizationSwitcherRow(page, unpaid.name)).not.toHaveAttribute("aria-current");
      await expect(organizationSwitcherRow(page, unpaid.name)).toContainText("Not finished");
      await organizationSwitcherRow(page, unpaid.name).click();
      await expectSetupOf(page, unpaid.id);

      await page.getByRole("button", { name: /Logged in as/u }).click();
      await expect(page.getByRole("link", { name: /^Go to /u })).toHaveCount(1);
      await page.getByRole("link", { name: `Go to ${paid.name}`, exact: true }).click();
      await expect(page).toHaveURL((url) => url.pathname === routes.organizationHome(paid.slug));
    });

    await test.step("pick the unpaid one on Connect, stay on Connect, and finish its setup", async () => {
      await sidebarLinks(page).filter({ hasText: "Connect" }).click();
      await expectInAppConnectPage(page);
      await organizationSwitcherButton(page, paid.name).click();
      await organizationSwitcherRow(page, unpaid.name).click();
      await expect(page).toHaveURL(
        (url) => url.pathname === routes.organizationConnect(unpaid.slug),
      );
      await expectInAppConnectPage(page);
      await sidebarLinks(page).filter({ hasText: "Settings" }).click();
      await expect(organizationSettingsHeading(page)).toBeVisible();
      await expect(settingsLinks(page)).toHaveText(["Back", "Organization settings"]);
      await finishSetup(page).click();
      await expectSetupOf(page, unpaid.id);
    });

    await test.step("a link to the setup of one opens that one, not the last used", async () => {
      const seen = page.waitForResponse((res) => res.url().endsWith(`/${paid.id}/seen`));
      await page.goto(routes.organizationHome(paid.slug));
      await seen;
      await page.goto(`${routes.onboarding}?organization=${unpaid.id}`);
      await expectSetupOf(page, unpaid.id);
    });
  });

  test("logs out from the setup's top bar", async () => {
    await page.goto(routes.onboarding);
    await expect(websiteHeading(page)).toBeVisible();

    await page.getByRole("button", { name: /Logged in as/u }).click();
    await page.getByRole("button", { name: "Log out", exact: true }).click();

    await expect(page).toHaveURL(/\/login$/u);
  });
});

test.describe("Checkout on the way to a page (guest)", () => {
  test.beforeEach(async ({ context }) => {
    await context.clearCookies();
  });

  test("keeps the page through sign-up, verification, the address and a reload, and ignores another site", async ({
    apiRequest,
    context,
    page,
  }, testInfo) => {
    const email = uniqueEmail(testInfo.parallelIndex);
    await refusePreview(page);

    await test.step("open checkout signed out, and sign up", async () => {
      await page.goto(ACCOUNT_CHECKOUT);
      await expect(page).toHaveURL(
        (url) => url.pathname === routes.login && url.searchParams.get("next") === ACCOUNT_CHECKOUT,
      );
      await page.getByRole("link", { name: "Sign up", exact: true }).click();
      await enterEmailStep(page, email);
      await enterProfileStep(page, "E2E Return Founder");
      await acceptAndCreate(page);
      await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
    });

    await test.step("open the verification link, describe the company, save the address and reload", async () => {
      await page.goto(await latestEmailLink(apiRequest, email, "email-verification"));
      await expect(websiteHeading(page)).toBeVisible();
      await startWithoutWebsite(page);
      await describeCompany(page);
      await chooseGoals(page);
      await fillInCustomerYourself(page);
      await expect(addressHeading(page)).toBeVisible();
      await submitAddress(page);
      await expect(paymentHeading(page)).toBeVisible();
      await page.reload();
      await expect(paymentHeading(page)).toBeVisible();
    });

    await test.step("pay, and land on the page", async () => {
      const founderRequest = await founderApi(context);

      try {
        const organization = await onlyOrganization(founderRequest);
        await seedPlanActivationPending(page, organization.id);
        await page.reload();
        await expect(confirmingHeading(page)).toBeVisible();
        await seedOrganizationSubscriptionViaApi(founderRequest, organization.id, {
          status: "active",
        });
        await expect(page).toHaveURL((url) => url.pathname === routes.account);
      } finally {
        await founderRequest.dispose();
      }
    });

    await test.step("come back with a link to another site, and land on Leads", async () => {
      await page.goto(`${routes.onboarding}?next=${encodeURIComponent("https://example.com/x")}`);
      await expectLeadsPage(page);
    });
  });
});

import { e2e, errors, httpStatus, routes, time } from "@huglead/shared/constants";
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
import { expectLeadsPage } from "./support/leads-page";
import { latestEmailLink } from "./support/mail-outbox";
import {
  refuseCheckout,
  seedOrganizationSubscriptionViaApi,
  seedPlanActivationPending,
} from "./support/organization-subscription";
import {
  generalHeading,
  organizationSettingsGear,
  organizationSwitcherButton,
  organizationSwitcherRow,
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
  return page.getByRole("heading", { name: "Pay $100 a month", exact: true });
}

function confirmingHeading(page: Page): Locator {
  return page.getByRole("heading", { name: "Confirming your payment…", exact: true });
}

function tryAgain(page: Page): Locator {
  return page.getByRole("button", { name: "Try again", exact: true });
}

function finishSetup(page: Page): Locator {
  return page.getByRole("link", { name: "Finish setup", exact: true });
}

async function expectCheckoutOf(page: Page, organizationId: string): Promise<void> {
  await expect(page).toHaveURL(
    (url) =>
      url.pathname === routes.onboarding && url.searchParams.get("organization") === organizationId,
  );
  await expect(addressHeading(page)).toBeVisible();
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
  });

  test.afterEach(async () => {
    await context.close();
    await disposeSubjects([founder]);
  });

  test("goes from the first sign-in through address and payment to connect, then follows the subscription", async () => {
    await test.step("open the app, and land on the billing address with nothing to name", async () => {
      await page.goto(routes.dashboard);
      await expect(addressHeading(page)).toBeVisible();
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

    await test.step("open Connect in the app before paying, then go back to checkout", async () => {
      await page.goto(routes.connect);
      await expectInAppConnectPage(page);
      await finishSetup(page).click();
      await expect(addressHeading(page)).toBeVisible();
    });

    await test.step("before paying, every other page of the organization leads to its checkout", async () => {
      for (const path of [
        routes.organizationHome(organization.slug),
        routes.organizationSettings(organization.slug),
        routes.organizationMembers(organization.slug),
        routes.organizationBilling(organization.slug),
      ]) {
        await page.goto(path);
        await expectCheckoutOf(page, organization.id);
      }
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

    await test.step("pay, wait for the confirmation, and land on connect", async () => {
      await seedPlanActivationPending(page, organization.id);
      await page.reload();
      await expect(confirmingHeading(page)).toBeVisible();

      await seedOrganizationSubscriptionViaApi(founder.apiRequest, organization.id, {
        status: "active",
      });
      await expectInAppConnectPage(page);
    });

    await test.step("open the app again on Leads, and checkout again on connect", async () => {
      await page.goto(routes.dashboard);
      await expectLeadsPage(page);
      await page.goto(routes.onboarding);
      await expectInAppConnectPage(page);
    });

    await test.step("once the subscription is over, both lead to billing", async () => {
      for (const [entry, status] of [
        [routes.dashboard, "canceled"],
        [routes.onboarding, "paused"],
      ] as const) {
        await seedOrganizationSubscriptionViaApi(founder.apiRequest, organization.id, { status });
        await page.goto(entry);
        await expect(page, `${status} should lead to billing`).toHaveURL(
          (url) => url.pathname === routes.organizationBilling(organization.slug),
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
    await expect(addressHeading(page)).toBeVisible();
    await onlyOrganization(founder.apiRequest);
  });

  test("opens checkout for a saved address, and Back and Edit return to it", async () => {
    const organization = await createSubjectOrganization(founder, founder.tag, { noPlan: true });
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
      await expectInAppConnectPage(page);
    });
  });

  test("waits for the confirmation instead of opening checkout after a payment in another browser", async () => {
    const organization = await createSubjectOrganization(founder, founder.tag, { noPlan: true });
    await saveAddressViaApi(founder.apiRequest, organization.id);
    await refuseCheckout(page, organization.id, errors.SUBSCRIPTION_CONFIRMING);

    await page.goto(routes.onboarding);

    await expect(confirmingHeading(page)).toBeVisible();
    await expect(tryAgain(page)).toHaveCount(0);
  });

  test("says an earlier payment is still being processed, and opens checkout again once it failed", async () => {
    const organization = await createSubjectOrganization(founder, founder.tag, { noPlan: true });
    const processing = page.getByRole("alert").filter({ hasText: STILL_PROCESSING });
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
    const sidebarLinks = page.getByRole("navigation", { name: "Sidebar" }).getByRole("link");

    await test.step("with one organization, its settings open from the switcher and its members from the sidebar", async () => {
      await page.goto(routes.account);
      await expect(sidebarLinks).toHaveText(["Leads", "Connect", "Members", "Billing"]);
      await organizationSwitcherButton(page, paid.name).click();
      await expect(organizationSwitcherRow(page, paid.name)).toHaveAttribute(
        "aria-current",
        "true",
      );
      await organizationSettingsGear(page, paid.name).click();
      await expect(generalHeading(page)).toBeVisible();

      await sidebarLinks.filter({ hasText: "Members" }).click();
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
      await expectCheckoutOf(page, unpaid.id);

      await page.getByRole("button", { name: /Logged in as/u }).click();
      await expect(page.getByRole("link", { name: /^Go to /u })).toHaveCount(1);
      await page.getByRole("link", { name: `Go to ${paid.name}`, exact: true }).click();
      await expect(page).toHaveURL((url) => url.pathname === routes.organizationHome(paid.slug));
    });

    await test.step("pick the unpaid one on Connect, stay on Connect, and finish its setup", async () => {
      await sidebarLinks.filter({ hasText: "Connect" }).click();
      await expectInAppConnectPage(page);
      await organizationSwitcherButton(page, paid.name).click();
      await organizationSwitcherRow(page, unpaid.name).click();
      await expect(page).toHaveURL(
        (url) => url.pathname === routes.organizationConnect(unpaid.slug),
      );
      await expectInAppConnectPage(page);
      await sidebarLinks.filter({ hasText: "Billing" }).click();
      await expectCheckoutOf(page, unpaid.id);

      await page.goBack();
      await expectInAppConnectPage(page);
      await organizationSwitcherButton(page, unpaid.name).click();
      await organizationSettingsGear(page, unpaid.name).click();
      await expectCheckoutOf(page, unpaid.id);
    });

    await test.step("a link from before the rename opens the checkout of the same one", async () => {
      const seen = page.waitForResponse((res) => res.url().endsWith(`/${paid.id}/seen`));
      await page.goto(routes.organizationHome(paid.slug));
      await seen;
      await page.goto(`${routes.onboarding}?team=${unpaid.id}`);
      await expect(addressHeading(page)).toBeVisible();
    });
  });

  test("logs out from the checkout's top bar", async () => {
    await page.goto(routes.onboarding);
    await expect(addressHeading(page)).toBeVisible();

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

    await test.step("open the verification link, save the address and reload", async () => {
      await page.goto(await latestEmailLink(apiRequest, email, "email-verification"));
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

    await test.step("come back with a link to another site, and land on connect", async () => {
      await page.goto(`${routes.onboarding}?next=${encodeURIComponent("https://example.com/x")}`);
      await expectInAppConnectPage(page);
    });
  });
});

import { emails, errors, httpStatus, routes, time } from "@huglead/shared/constants";
import {
  OrganizationPlanResponseSchema,
  type OrganizationPlanDto,
  type OrganizationResponse,
} from "@huglead/shared/dtos";
import type {
  APIRequestContext,
  BrowserContext,
  Locator,
  Page,
  Request,
  Route,
} from "@playwright/test";
import { expect, test, webOrigin } from "./fixtures";
import { addColleague, setColleagueRole, type Colleague } from "./support/colleague";
import { expectInAppConnectPage } from "./support/connect-page";
import { seedConsentCookie } from "./support/consent";
import { calendarDateText } from "./support/human-date";
import {
  isPlanRead,
  lapseOrganizationViaApi,
  refuseCheckout,
  seedOrganizationSubscriptionViaApi,
  seedPlanActivationPending,
  waitForPlanRead,
} from "./support/organization-subscription";
import { recordRequests } from "./support/page-data";
import { organizationSettingsGear, organizationSwitcherButton } from "./support/sidebar";
import { uniqueSlug } from "./support/unique";

function utcNoonDaysFromNow(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  date.setUTCHours(12, 0, 0, 0);
  return date.toISOString();
}

const PERIOD_END = utcNoonDaysFromNow(10);
const PERIOD_END_LABEL = calendarDateText(PERIOD_END);

const ENDED_LINE = "Your subscription has ended";
const CONFIRMING_LINE = "Confirming your payment";
const DELAYED_DETAIL = /^This is taking longer than usual\./u;
const PAYMENT_METHOD_URL = "https://sandbox-checkout.paddle.com/e2e-payment-method";
const SUBSCRIPTION_ACTION =
  /^(?:Subscribe|Update payment method|Keep subscription|Cancel subscription)$/u;

const ACTIVE_PLAN: OrganizationPlanDto = {
  accessState: "normal",
  canManage: true,
  cancelsAt: null,
  currentPeriodEnd: PERIOD_END,
  currentPeriodStart: null,
  status: "active",
};

async function createOrganization(
  apiRequest: APIRequestContext,
  name: string,
  slug: string,
): Promise<string> {
  const res = await apiRequest.post("/api/organizations", { data: { name, slug } });
  expect(res.status()).toBe(httpStatus.CREATED);
  const body = (await res.json()) as OrganizationResponse;
  return body.data.id;
}

async function deleteOrganizationIfPresent(
  apiRequest: APIRequestContext,
  organizationId: string,
): Promise<void> {
  await apiRequest.delete(`/api/organizations/${organizationId}`);
}

async function saveBillingAddressViaApi(
  apiRequest: APIRequestContext,
  organizationId: string,
): Promise<void> {
  const saved = await apiRequest.put(`/api/organizations/${organizationId}/billing/address`, {
    data: {
      city: "San Francisco",
      country: "US",
      line1: "500 Terry A Francois Blvd",
      name: "Plan Holder",
      postalCode: "94158",
      state: "CA",
    },
  });

  expect(saved.ok(), `saving the billing address failed: ${await saved.text()}`).toBe(true);
}

async function createEndedOrganization(
  apiRequest: APIRequestContext,
  name: string,
  slug: string,
): Promise<string> {
  const organizationId = await createOrganization(apiRequest, name, slug);
  await saveBillingAddressViaApi(apiRequest, organizationId);
  await lapseOrganizationViaApi(apiRequest, organizationId);
  return organizationId;
}

async function readPeriodEnd(
  apiRequest: APIRequestContext,
  organizationId: string,
): Promise<string> {
  const res = await apiRequest.get(`/api/organizations/${organizationId}/subscription`);
  expect(res.ok(), `reading the subscription failed: ${await res.text()}`).toBe(true);
  const { currentPeriodEnd } = OrganizationPlanResponseSchema.parse(await res.json()).data;

  if (currentPeriodEnd === null) {
    throw new Error("a seeded subscription should have a period end");
  }

  return currentPeriodEnd;
}

function fulfillJson(route: Route, status: number, body: unknown): Promise<void> {
  return route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(body),
  });
}

interface OrganizationPlanMock {
  calls: ReadonlyArray<string>;
  set: (next: OrganizationPlanDto) => void;
}

async function mockOrganizationPlan(
  page: Page,
  organizationId: string,
): Promise<OrganizationPlanMock> {
  const calls: string[] = [];
  let current = ACTIVE_PLAN;

  const handle = async (route: Route): Promise<void> => {
    const request = route.request();

    if (request.method() !== "GET") {
      calls.push(`${request.method()} ${new URL(request.url()).pathname}`);
    }

    await fulfillJson(route, httpStatus.OK, { success: true, data: current });
  };

  await page.route(`**/api/organizations/${organizationId}/subscription`, handle);
  await page.route(`**/api/organizations/${organizationId}/subscription/pending`, handle);

  return {
    calls,
    set: (next) => {
      current = next;
    },
  };
}

function subscriptionSection(page: Page): Locator {
  return page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Subscription", exact: true, level: 5 }) })
    .filter({ hasNot: page.locator("section") });
}

function stateLine(section: Locator, line: string): Locator {
  return section.getByRole("heading", { exact: true, level: 3, name: line });
}

function renewalLine(section: Locator, periodEnd: string): Locator {
  return section.getByText(`Renews on ${calendarDateText(periodEnd)}`, { exact: true });
}

function subscribeButton(section: Locator): Locator {
  return section.getByRole("button", { exact: true, name: "Subscribe" });
}

function isOrganizationListRead(request: Request): boolean {
  return request.method() === "GET" && new URL(request.url()).pathname === "/api/organizations";
}

function isBillingRead(request: Request, organizationId: string): boolean {
  return (
    request.method() === "GET" &&
    new URL(request.url()).pathname === `/api/organizations/${organizationId}/billing`
  );
}

test.describe("Subscribing (authenticated, owner)", () => {
  test("opens checkout for the one plan at $100 a month, billed today", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-checkout");
    const organizationId = await createEndedOrganization(
      apiRequest,
      "Plan Checkout Organization",
      slug,
    );
    const section = subscriptionSection(page);
    const checkout = page.getByRole("dialog", { name: "Checkout" });

    try {
      await page.route(`**/api/organizations/${organizationId}/subscription/checkout`, (route) =>
        fulfillJson(route, httpStatus.OK, {
          success: true,
          data: { transactionId: "txn_e2e_organization_plan" },
        }),
      );

      await test.step("the owner opens billing after the subscription ended", async () => {
        await page.goto(routes.organizationBilling(slug));
        await expect(stateLine(section, ENDED_LINE)).toBeVisible();
        await expect(
          section.getByRole("button"),
          "an ended subscription should offer one way back, with nothing to choose",
        ).toHaveText(["Subscribe"]);
        await expect(section.getByRole("radio")).toHaveCount(0);
      });

      await test.step("the owner subscribes", async () => {
        const checkoutRequest = page.waitForRequest(
          (request) =>
            request.url().endsWith(`/organizations/${organizationId}/subscription/checkout`) &&
            request.method() === "POST",
        );
        await subscribeButton(section).click();
        expect((await checkoutRequest).postData(), "checkout should take no choices").toBeNull();

        await expect(
          checkout.getByRole("heading", { level: 4, name: "Subscribe to Huglead" }),
        ).toBeVisible();
        await expect(
          checkout.getByText(
            "$100 a month, plus tax. Billed today, then every month until you cancel.",
            { exact: true },
          ),
        ).toBeVisible();
      });

      await test.step("the owner closes checkout and can start again", async () => {
        await checkout.getByRole("button", { name: "Close" }).click();
        await expect(checkout).toHaveCount(0);
        await expect(subscribeButton(section)).toBeEnabled();
      });
    } finally {
      await deleteOrganizationIfPresent(apiRequest, organizationId);
    }
  });

  test("says checkout is unavailable when the payment provider is down, and opens no dialog", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-checkout-down");
    const organizationId = await createEndedOrganization(
      apiRequest,
      "Plan Checkout Down Organization",
      slug,
    );
    const section = subscriptionSection(page);

    try {
      await page.goto(routes.organizationBilling(slug));
      await subscribeButton(section).click();

      await expect(
        page.getByText("Checkout is unavailable right now. Try again in a moment.", {
          exact: true,
        }),
      ).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(subscribeButton(section), "the owner should be able to retry").toBeEnabled();
    } finally {
      await deleteOrganizationIfPresent(apiRequest, organizationId);
    }
  });

  test("says an earlier payment is still being processed, and opens checkout again once it failed", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-paying");
    const organizationId = await createEndedOrganization(
      apiRequest,
      "Plan Payment In Progress Organization",
      slug,
    );
    const section = subscriptionSection(page);

    try {
      await refuseCheckout(page, organizationId, errors.PAYMENT_IN_PROGRESS);

      await test.step("the owner subscribes while the payment is in progress", async () => {
        await page.goto(routes.organizationBilling(slug));
        await subscribeButton(section).click();
        await expect(
          page.getByText(
            "Your last payment is still being processed. Try again in a few minutes.",
            { exact: true },
          ),
        ).toBeVisible();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(stateLine(section, CONFIRMING_LINE)).toHaveCount(0);
      });

      await test.step("the owner reloads, and can subscribe once the payment failed", async () => {
        await page.route(`**/api/organizations/${organizationId}/subscription/checkout`, (route) =>
          fulfillJson(route, httpStatus.OK, {
            success: true,
            data: { transactionId: "txn_e2e_after_failed_payment" },
          }),
        );
        await page.reload();
        await subscribeButton(section).click();
        await expect(page.getByRole("dialog", { name: "Checkout" })).toBeVisible();
      });
    } finally {
      await deleteOrganizationIfPresent(apiRequest, organizationId);
    }
  });

  test("refuses a second checkout and shows the subscription that went live in the meantime", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-checkout-live");
    const organizationId = await createEndedOrganization(
      apiRequest,
      "Plan Already Live Organization",
      slug,
    );
    const section = subscriptionSection(page);

    try {
      await page.goto(routes.organizationBilling(slug));
      await expect(subscribeButton(section)).toBeEnabled();
      await seedOrganizationSubscriptionViaApi(apiRequest, organizationId, { status: "active" });
      const periodEnd = await readPeriodEnd(apiRequest, organizationId);

      await subscribeButton(section).click();

      await expect(
        page.getByText("You already have a subscription.", { exact: true }),
      ).toBeVisible();
      await expect(renewalLine(section, periodEnd)).toBeVisible();
      await expect(subscribeButton(section)).toHaveCount(0);
      await expect(page.getByRole("dialog")).toHaveCount(0);
    } finally {
      await deleteOrganizationIfPresent(apiRequest, organizationId);
    }
  });

  test("keeps the address form working when the subscription fails to load, and Try again recovers", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-error");
    const organizationId = await createOrganization(apiRequest, "Plan Error Organization", slug);
    const section = subscriptionSection(page);
    const subscriptionRoute = `**/api/organizations/${organizationId}/subscription`;

    try {
      await saveBillingAddressViaApi(apiRequest, organizationId);
      await page.route(subscriptionRoute, (route) =>
        fulfillJson(route, httpStatus.INTERNAL_SERVER_ERROR, {
          success: false,
          message: errors.INTERNAL_SERVER_ERROR,
        }),
      );

      await test.step("the owner opens billing while the subscription can't be read", async () => {
        await page.goto(routes.organizationBilling(slug));
        await expect(
          section.getByText("We couldn't load your subscription.", { exact: true }),
        ).toBeVisible();
      });

      await test.step("the owner changes the billing address anyway", async () => {
        await page.getByRole("button", { exact: true, name: "Edit" }).click();
        await page.getByLabel("City").fill("Oakland");
        await page.getByRole("button", { exact: true, name: "Save address" }).click();
        await expect(page.getByText("Billing address saved", { exact: true })).toBeVisible();
      });

      await test.step("the owner tries again once it can be read", async () => {
        await page.unroute(subscriptionRoute);
        await section.getByRole("button", { exact: true, name: "Try again" }).click();
        await expect(
          renewalLine(section, await readPeriodEnd(apiRequest, organizationId)),
        ).toBeVisible();
      });
    } finally {
      await deleteOrganizationIfPresent(apiRequest, organizationId);
    }
  });
});

test.describe("Confirming a completed checkout (authenticated, owner)", () => {
  test("keeps checking after checkout completes, then shows the live subscription and refreshes only the organization list", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-confirming");
    const organizationId = await createEndedOrganization(
      apiRequest,
      "Plan Confirming Organization",
      slug,
    );
    const section = subscriptionSection(page);
    const confirming = stateLine(section, CONFIRMING_LINE);
    const planReads = recordRequests(page, (request) => isPlanRead(request, organizationId));
    const billingReads = recordRequests(page, (request) => isBillingRead(request, organizationId));

    try {
      await seedPlanActivationPending(page, organizationId);

      await test.step("the owner opens billing while a completed checkout is confirming", async () => {
        await page.goto(routes.organizationBilling(slug));
        await expect(confirming, "the pending checkout should outlive the page").toBeVisible();
        await expect(
          section.getByRole("button"),
          "a confirming checkout should offer no second one",
        ).toHaveCount(0);
      });

      await test.step("the owner waits on the billing page", async () => {
        await expect
          .poll(() => planReads.length, "the page should read again while it confirms")
          .toBeGreaterThan(1);
        await expect(confirming).toBeVisible();
      });

      await test.step("the subscription goes live while the owner waits", async () => {
        await seedOrganizationSubscriptionViaApi(apiRequest, organizationId, { status: "active" });
        const periodEnd = await readPeriodEnd(apiRequest, organizationId);
        const billingReadsBeforeLive = billingReads.length;
        const organizationListRefresh = page.waitForResponse((response) =>
          isOrganizationListRead(response.request()),
        );
        await waitForPlanRead(page, organizationId);
        await expect(
          renewalLine(section, periodEnd),
          "the live subscription should replace the wait without a reload",
        ).toBeVisible();
        await expect(confirming).toHaveCount(0);
        await organizationListRefresh;
        expect(
          billingReads,
          "going live should refresh the organization list without re-reading billing",
        ).toHaveLength(billingReadsBeforeLive);
      });
    } finally {
      await deleteOrganizationIfPresent(apiRequest, organizationId);
    }
  });

  test("offers support and no second checkout once confirming outlasts two minutes", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-confirm-late");
    const organizationId = await createEndedOrganization(
      apiRequest,
      "Plan Late Confirmation Organization",
      slug,
    );
    const section = subscriptionSection(page);
    const delayed = section.getByText(DELAYED_DETAIL);

    try {
      await page.clock.install();
      await seedPlanActivationPending(page, organizationId);

      await test.step("the owner opens billing while a checkout confirms", async () => {
        await page.goto(routes.organizationBilling(slug));
        await expect(stateLine(section, CONFIRMING_LINE)).toBeVisible();
        await expect(delayed).toHaveCount(0);
      });

      await test.step("the owner waits past the two-minute confirmation window", async () => {
        await page.clock.fastForward(time.TWO_MINUTES);
        await expect(delayed).toBeVisible();
        await expect(
          section.getByRole("link", { exact: true, name: emails.support }),
        ).toHaveAttribute("href", `mailto:${emails.support}`);
        await expect(
          section.getByRole("button"),
          "a payment that is only late should never be offered again",
        ).toHaveCount(0);
      });

      await test.step("the owner reloads billing", async () => {
        await page.reload();
        await expect(delayed, "the late confirmation should outlive the page").toBeVisible();
        await expect(section.getByRole("button")).toHaveCount(0);
      });
    } finally {
      await deleteOrganizationIfPresent(apiRequest, organizationId);
    }
  });

  test("waits for the confirmation instead of opening checkout when the owner already paid in another browser", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-paid-elsewhere");
    const organizationId = await createEndedOrganization(
      apiRequest,
      "Plan Paid Elsewhere Organization",
      slug,
    );
    const section = subscriptionSection(page);
    const confirming = stateLine(section, CONFIRMING_LINE);

    try {
      await refuseCheckout(page, organizationId, errors.SUBSCRIPTION_CONFIRMING);

      await test.step("the owner subscribes in a browser that knows of no payment", async () => {
        await page.goto(routes.organizationBilling(slug));
        await subscribeButton(section).click();
        await expect(confirming).toBeVisible();
        await expect(section.getByRole("button")).toHaveCount(0);
        await expect(page.getByRole("dialog")).toHaveCount(0);
      });

      await test.step("the owner reloads billing", async () => {
        await page.reload();
        await expect(confirming, "the wait should outlive the page").toBeVisible();
      });
    } finally {
      await deleteOrganizationIfPresent(apiRequest, organizationId);
    }
  });

  test("offers to subscribe again when an old checkout never confirmed here and the subscription has since ended", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-confirm-stale");
    const organizationId = await createEndedOrganization(
      apiRequest,
      "Plan Stale Confirmation Organization",
      slug,
    );
    const section = subscriptionSection(page);

    try {
      await seedPlanActivationPending(page, organizationId, Date.now() - time.THIRTY_DAYS);
      await page.goto(routes.organizationBilling(slug));

      await expect(stateLine(section, ENDED_LINE)).toBeVisible();
      await expect(subscribeButton(section)).toBeEnabled();
    } finally {
      await deleteOrganizationIfPresent(apiRequest, organizationId);
    }
  });
});

test.describe("A live subscription (authenticated, owner)", () => {
  test("cancels after naming the last day of access, then keeps the subscription again", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-cancel");
    const organizationId = await createOrganization(apiRequest, "Plan Cancel Organization", slug);
    const section = subscriptionSection(page);
    const cancel = section.getByRole("button", { exact: true, name: "Cancel subscription" });

    try {
      const plan = await mockOrganizationPlan(page, organizationId);

      await test.step("the owner opens billing", async () => {
        await page.goto(routes.organizationBilling(slug));
        await expect(stateLine(section, "$100 a month")).toBeVisible();
        await expect(section.getByText("Active", { exact: true })).toBeVisible();
        await expect(renewalLine(section, PERIOD_END)).toBeVisible();
        await expect(
          section.getByRole("button"),
          "a live subscription should offer the card and canceling, and no plan change",
        ).toHaveText(["Update payment method", "Cancel subscription"]);
      });

      await test.step("the owner cancels", async () => {
        await cancel.click();
        const dialog = page.getByRole("dialog", { name: "Cancel your subscription?" });
        await expect(
          dialog.getByText(`Your last day of access is ${PERIOD_END_LABEL}.`),
        ).toBeVisible();

        plan.set({ ...ACTIVE_PLAN, cancelsAt: PERIOD_END });
        await dialog.getByRole("button", { exact: true, name: "Cancel subscription" }).click();

        await expect(dialog).toHaveCount(0);
        await expect(stateLine(section, `Ends on ${PERIOD_END_LABEL}`)).toBeVisible();
        await expect(
          section.getByText("You keep access until then.", { exact: true }),
        ).toBeVisible();
        await expect(cancel).toHaveCount(0);
      });

      await test.step("the owner keeps the subscription", async () => {
        plan.set(ACTIVE_PLAN);
        await section.getByRole("button", { exact: true, name: "Keep subscription" }).click();
        await expect(renewalLine(section, PERIOD_END)).toBeVisible();
        await expect(cancel).toBeVisible();
      });

      expect(plan.calls).toEqual([
        `DELETE /api/organizations/${organizationId}/subscription`,
        `DELETE /api/organizations/${organizationId}/subscription/pending`,
      ]);
    } finally {
      await deleteOrganizationIfPresent(apiRequest, organizationId);
    }
  });

  test("offers to keep a canceled subscription whose last payment failed", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-overdue-ending");
    const organizationId = await createOrganization(
      apiRequest,
      "Plan Overdue Ending Organization",
      slug,
    );
    const section = subscriptionSection(page);

    try {
      const plan = await mockOrganizationPlan(page, organizationId);
      plan.set({ ...ACTIVE_PLAN, cancelsAt: PERIOD_END, status: "past_due" });
      await page.goto(routes.organizationBilling(slug));
      await expect(stateLine(section, "Payment overdue")).toBeVisible();
      await expect(section.getByText(`Ends on ${PERIOD_END_LABEL}`)).toBeVisible();
      await expect(
        section.getByRole("button"),
        "a subscription that is already ending should not offer to cancel again",
      ).toHaveText(["Update payment method", "Keep subscription"]);
    } finally {
      await deleteOrganizationIfPresent(apiRequest, organizationId);
    }
  });

  test("changes nothing and says so when the payment provider is down", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-provider-down");
    const organizationId = await createOrganization(
      apiRequest,
      "Plan Provider Down Organization",
      slug,
    );
    const section = subscriptionSection(page);
    const line = renewalLine(section, await readPeriodEnd(apiRequest, organizationId));
    const updateCard = section.getByRole("button", { exact: true, name: "Update payment method" });

    try {
      await page.goto(routes.organizationBilling(slug));

      await test.step("the owner tries to update the card", async () => {
        await updateCard.click();
        await expect(
          page.getByText("The payment page is unavailable right now. Try again in a moment.", {
            exact: true,
          }),
        ).toBeVisible();
        await expect(page).toHaveURL(new RegExp(`${routes.organizationBilling(slug)}$`, "u"));
        await expect(updateCard).toBeEnabled();
      });

      await test.step("the owner tries to cancel", async () => {
        await section.getByRole("button", { exact: true, name: "Cancel subscription" }).click();
        const dialog = page.getByRole("dialog", { name: "Cancel your subscription?" });
        await dialog.getByRole("button", { exact: true, name: "Cancel subscription" }).click();
        await expect(
          page.getByText("Billing is unavailable right now. Try again in a moment.", {
            exact: true,
          }),
        ).toBeVisible();
        await dialog.getByRole("button", { exact: true, name: "Go back" }).click();
        await expect(line, "a refused cancel should leave the subscription renewing").toBeVisible();
      });
    } finally {
      await deleteOrganizationIfPresent(apiRequest, organizationId);
    }
  });

  test("opens the provider's card page in this tab, or names who can when it isn't this owner", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-card");
    const organizationId = await createOrganization(apiRequest, "Plan Card Organization", slug);
    const paymentMethodRoute = `**/api/organizations/${organizationId}/subscription/payment-method`;
    const updateCard = subscriptionSection(page).getByRole("button", {
      exact: true,
      name: "Update payment method",
    });

    try {
      await test.step("an owner who didn't subscribe is told who can update the card", async () => {
        await page.route(paymentMethodRoute, (route) =>
          fulfillJson(route, httpStatus.NOT_FOUND, { success: false, message: errors.NOT_FOUND }),
        );
        await page.goto(routes.organizationBilling(slug));
        await updateCard.click();
        await expect(
          page.getByText("Only the person who subscribed can update the card. Ask them to do it.", {
            exact: true,
          }),
        ).toBeVisible();
        await expect(page).toHaveURL(new RegExp(`${routes.organizationBilling(slug)}$`, "u"));
        await page.unroute(paymentMethodRoute);
      });

      await test.step("the owner who subscribed lands on the provider's page", async () => {
        await page.route(paymentMethodRoute, (route) =>
          fulfillJson(route, httpStatus.OK, { success: true, data: { url: PAYMENT_METHOD_URL } }),
        );
        await page.route(PAYMENT_METHOD_URL, (route) =>
          route.fulfill({
            status: httpStatus.OK,
            contentType: "text/html",
            body: "<html lang='en'><body><h1>Paddle payment method</h1></body></html>",
          }),
        );
        await updateCard.click();
        await page.waitForURL(PAYMENT_METHOD_URL);
        expect(page.context().pages(), "the card page should not open a new tab").toHaveLength(1);
      });
    } finally {
      await deleteOrganizationIfPresent(apiRequest, organizationId);
    }
  });

  test("asks for a new card with access intact while payment is overdue, then limits access and points to support once paused", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-status");
    const organizationId = await createOrganization(apiRequest, "Plan Status Organization", slug);
    const section = subscriptionSection(page);
    const limited = page.getByRole("link", { exact: true, name: "Go to billing" });

    try {
      await test.step("the owner opens billing after a renewal charge failed", async () => {
        await seedOrganizationSubscriptionViaApi(apiRequest, organizationId, {
          status: "past_due",
        });
        await page.goto(routes.organizationBilling(slug));
        await expect(stateLine(section, "Payment overdue")).toBeVisible();
        await expect(section.getByText(/Add a new card to keep it\.$/u)).toBeVisible();
        await expect(
          section.getByRole("button", { exact: true, name: "Update payment method" }),
        ).toBeEnabled();
        await page.goto(routes.account);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(limited, "an overdue payment should not limit access").toHaveCount(0);
      });

      await test.step("the owner opens billing after the subscription was paused", async () => {
        await seedOrganizationSubscriptionViaApi(apiRequest, organizationId, { status: "paused" });
        await page.goto(routes.organizationBilling(slug));
        await expect(stateLine(section, "Paused")).toBeVisible();
        await expect(section.getByText("Access is limited", { exact: true })).toBeVisible();
        await expect(
          section.getByRole("link", { exact: true, name: emails.support }),
        ).toHaveAttribute("href", `mailto:${emails.support}`);
        await expect(section.getByRole("button")).toHaveCount(0);
        await page.goto(routes.organizationHome(slug));
        await expect(limited, "a paused subscription should limit access").toBeVisible();
      });
    } finally {
      await deleteOrganizationIfPresent(apiRequest, organizationId);
    }
  });
});

test.describe("A live subscription (authenticated, admin)", () => {
  test("shows an admin the renewal date with no actions", async ({ apiRequest, browser }) => {
    const slug = uniqueSlug("tp-admin");
    const organizationId = await createOrganization(apiRequest, "Plan Admin Organization", slug);
    let mate: Colleague | undefined;
    let mateContext: BrowserContext | undefined;

    try {
      const periodEnd = await readPeriodEnd(apiRequest, organizationId);
      const colleague = await addColleague(apiRequest, organizationId);
      mate = colleague;
      await setColleagueRole(apiRequest, organizationId, colleague, "admin");
      mateContext = await browser.newContext({
        baseURL: webOrigin,
        storageState: await colleague.apiRequest.storageState(),
      });
      await seedConsentCookie(mateContext);
      const matePage = await mateContext.newPage();
      const section = subscriptionSection(matePage);

      await matePage.goto(routes.organizationBilling(slug));
      await expect(renewalLine(section, periodEnd)).toBeVisible();
      await expect(section.getByRole("button", { name: SUBSCRIPTION_ACTION })).toHaveCount(0);
    } finally {
      await mateContext?.close();
      await mate?.apiRequest.dispose();
      await deleteOrganizationIfPresent(apiRequest, organizationId);
    }
  });
});

test.describe("Without a subscription (authenticated, member)", () => {
  test("opens Connect in the app and no other page of the organization", async ({
    apiRequest,
    browser,
  }) => {
    const slug = uniqueSlug("tp-member-ended");
    const organizationId = await createOrganization(apiRequest, "Ended Member Organization", slug);
    let mate: Colleague | undefined;
    let mateContext: BrowserContext | undefined;

    try {
      const colleague = await addColleague(apiRequest, organizationId);
      mate = colleague;
      await saveBillingAddressViaApi(apiRequest, organizationId);
      await lapseOrganizationViaApi(apiRequest, organizationId);
      mateContext = await browser.newContext({
        baseURL: webOrigin,
        storageState: await colleague.apiRequest.storageState(),
      });
      await seedConsentCookie(mateContext);
      const matePage = await mateContext.newPage();
      const restricted = matePage.getByRole("heading", { exact: true, name: "Access restricted" });

      await test.step("the member opens Connect", async () => {
        await matePage.goto(routes.connect);
        await expectInAppConnectPage(matePage);
        await expect(restricted).toHaveCount(0);
      });

      await test.step("the member opens the organization's settings from the switcher", async () => {
        await organizationSwitcherButton(matePage, "Ended Member Organization").click();
        await organizationSettingsGear(matePage, "Ended Member Organization").click();
        await expect(restricted).toBeVisible();
      });

      await test.step("the member opens every other page", async () => {
        for (const path of [
          routes.organizationHome(slug),
          routes.organizationSettings(slug),
          routes.organizationMembers(slug),
          routes.organizationBilling(slug),
        ]) {
          await matePage.goto(path);
          await expect(restricted, `${path} should stay closed`).toBeVisible();
        }
      });
    } finally {
      await mateContext?.close();
      await mate?.apiRequest.dispose();
      await deleteOrganizationIfPresent(apiRequest, organizationId);
    }
  });
});

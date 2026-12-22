import type { BillingInterval, TeamPlanKey } from "@automark/shared/constants";
import {
  e2e,
  emails,
  errors,
  httpStatus,
  planLimits,
  routes,
  time,
} from "@automark/shared/constants";
import {
  TeamPlanResponseSchema,
  type BillingAddressDto,
  type TeamPlanDto,
  type TeamResponse,
} from "@automark/shared/dtos";
import type {
  APIRequestContext,
  BrowserContext,
  Locator,
  Page,
  Request,
  Route,
} from "@playwright/test";
import { planStatusLabels } from "../src/lib/plan-display.util";
import { expect, test, webOrigin } from "./fixtures";
import { seedConsentCookie } from "./support/consent";
import { calendarDateText } from "./support/human-date";
import { metaLinePattern, type MetaLineItem } from "./support/meta-line";
import { recordRequests } from "./support/page-data";
import { escapeRegExp } from "./support/regexp";
import {
  isPlanRead,
  lapseTeamViaApi,
  seedPlanActivationPending,
  seedTeamSubscriptionViaApi,
  waitForPlanRead,
} from "./support/team-subscription";
import { addTeammate, setTeammateRole, type Teammate } from "./support/teammate";
import { expectHint, tooltip } from "./support/tooltip";
import { uniqueSlug } from "./support/unique";

function utcNoonDaysFromNow(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  date.setUTCHours(12, 0, 0, 0);
  return date.toISOString();
}

const PERIOD_END = utcNoonDaysFromNow(10);
const PERIOD_END_LABEL = calendarDateText(PERIOD_END);
const YEAR_END = utcNoonDaysFromNow(365);
const YEAR_END_LABEL = calendarDateText(YEAR_END);
const TRIAL_END = new Date(Date.now() + 4 * time.ONE_DAY - time.ONE_HOUR).toISOString();
const TRIAL_END_LABEL = calendarDateText(TRIAL_END);
const TRIAL_TIME_LEFT = "4 days left";

const ADDRESS_REQUIRED_NOTICE = "Add a billing address in the section below, then pick a plan.";
const CHECKOUT_CONFIRMING_NOTICE =
  "Checkout is complete. Team access resumes once the subscription is confirmed.";
const CHECKOUT_DELAYED_NOTICE =
  "Confirmation is taking longer than expected. This page keeps checking and shows the " +
  "subscription once it is confirmed. Contact support if it stays like this.";
const CANCELED_CHOOSE_PLAN_NOTICE =
  /^This subscription is canceled and team access is restricted\. Choose a plan below/u;
const START_TRIAL = "Start 7-day trial";
const SUBSCRIBE = "Subscribe";
const TRIAL_INTRO = "Each plan is free for 7 days. A card is required; nothing is charged today.";
const USED_TRIAL_INTRO =
  "Each owner gets one 7-day trial, and this team's owner has used it. The plan you choose is " +
  "billed today.";
const ENTERPRISE_ROW = "Enterprise · 25+ members, SSO, SLA";
const CHECKOUT_TRANSACTION_ID = "txn_e2e_team_plan";

const RENEWS: Readonly<Record<BillingInterval, string>> = {
  month: "monthly",
  year: "annually",
};

const TRIAL_RENEWAL_TERMS: Readonly<Record<BillingInterval, string>> = {
  month: "Monthly renewal after trial",
  year: "Annual renewal after trial",
};

function trialCheckoutTerms(interval: BillingInterval): string {
  return (
    "A card is required; nothing is charged today. Unless you cancel before the trial ends, the " +
    `plan renews ${RENEWS[interval]} at the flat team price above, plus tax.`
  );
}

function usedTrialCheckoutTerms(interval: BillingInterval): string {
  return (
    "This team's owner has used their 7-day trial, so the plan is billed today, plus tax. It " +
    `renews ${RENEWS[interval]} at the flat team price above until you cancel.`
  );
}

const SWITCH_TO_ANNUAL_BUTTON = "Switch to annual";
const SWITCH_TO_ANNUAL_DIALOG = "Switch to annual (2 months free)";
const SWITCH_TO_MONTHLY_AT_RENEWAL = "Switch to monthly at renewal";

const OPENING = "Opening…";
const PAYMENT_METHOD_URL = "https://sandbox-checkout.paddle.com/e2e-payment-method";

const CHECKOUT_UNAVAILABLE = "Checkout isn't available right now. Try again in a few minutes.";
const PLAN_ACTION_BUTTON =
  /^(?:Change plan|Switch to (?:annual|monthly)|Update payment method|Cancel subscription)/u;

const RETIRED_PLAN_COPY = /per user|seat|14-day/iu;

const PAYMENT_METHOD_WRONG_ACCOUNT_MESSAGE =
  "Only the account that bought this plan can update its card. Ask whoever set up billing for " +
  "this team.";

const PAYMENT_METHOD_PAUSED_MESSAGE =
  "This subscription is paused, so its payment method can't be changed. Email " +
  `${emails.support} to have it resumed.`;

const DOWNGRADE_HOLD_COPY = /can't grow past/u;

const INVITE_OVERFLOW_MESSAGE =
  "Unavailable: this team's members and pending invites add up to more than Team allows " +
  "(5 members). Revoke a pending invite first.";

interface PlanCardExpectation {
  annualPrice: string;
  label: string;
  members: string;
  price: string;
}

const PLAN_CARDS: ReadonlyArray<PlanCardExpectation> = [
  { annualPrice: "$100/yr", label: "Solo", members: "1 member", price: "$10/mo" },
  { annualPrice: "$500/yr", label: "Team", members: "Up to 5 members", price: "$50/mo" },
  { annualPrice: "$2,000/yr", label: "Business", members: "Up to 25 members", price: "$200/mo" },
];

interface PlanRowExpectation {
  action: string;
  hint?: string;
  interval?: BillingInterval;
  label: string;
}

const SAVED_ADDRESS: BillingAddressDto = {
  id: "00000000-0000-0000-0000-0000000000b1",
  name: "Plan Holder",
  country: "US",
  line1: "500 Terry A Francois Blvd",
  line2: null,
  city: "San Francisco",
  state: "CA",
  postalCode: "94158",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

async function createTeam(
  apiRequest: APIRequestContext,
  name: string,
  slug: string,
): Promise<string> {
  const res = await apiRequest.post("/api/teams", { data: { name, slug } });
  expect(res.status()).toBe(httpStatus.CREATED);
  const body = (await res.json()) as TeamResponse;
  return body.data.id;
}

async function deleteTeamIfPresent(apiRequest: APIRequestContext, teamId: string): Promise<void> {
  await apiRequest.delete(`/api/teams/${teamId}`);
}

async function saveBillingAddressViaApi(
  apiRequest: APIRequestContext,
  teamId: string,
): Promise<void> {
  const saved = await apiRequest.put(`/api/teams/${teamId}/billing/address`, {
    data: {
      city: SAVED_ADDRESS.city,
      country: SAVED_ADDRESS.country,
      line1: SAVED_ADDRESS.line1,
      name: SAVED_ADDRESS.name,
      postalCode: SAVED_ADDRESS.postalCode,
      state: SAVED_ADDRESS.state,
    },
  });

  expect(saved.ok(), `saving the billing address failed: ${await saved.text()}`).toBe(true);
}

async function mockBillingAddress(
  page: Page,
  teamId: string,
  address: BillingAddressDto | null,
): Promise<void> {
  await page.route(`**/api/teams/${teamId}/billing`, (route) =>
    route.fulfill({
      status: httpStatus.OK,
      contentType: "application/json",
      body: JSON.stringify({ success: true, data: { address } }),
    }),
  );
}

function teamPlanDto(plan: TeamPlanKey | null, overrides: Partial<TeamPlanDto> = {}): TeamPlanDto {
  return {
    plan,
    onboardingPlan: null,
    onboardingBillingInterval: null,
    accessState: plan === null ? "restricted" : "normal",
    status: plan === null ? null : "active",
    billingInterval: plan === null ? null : "month",
    trialEligible: true,
    memberCount: 1,
    limits: plan === null ? null : planLimits[plan],
    prices: e2e.PLAN_PRICES,
    currentPeriodStart: null,
    currentPeriodEnd: plan === null ? null : PERIOD_END,
    pendingChange: null,
    canManage: true,
    ...overrides,
  };
}

interface TeamPlanMock {
  calls: ReadonlyArray<string>;
  set: (next: TeamPlanDto) => void;
}

async function mockTeamPlan(
  page: Page,
  teamId: string,
  initial: TeamPlanDto,
): Promise<TeamPlanMock> {
  const calls: string[] = [];
  let current = initial;

  const handle = async (route: Route, suffix: string): Promise<void> => {
    const method = route.request().method();

    if (method !== "GET") {
      calls.push(`${method} ${suffix}`);
    }

    await route.fulfill({
      status: httpStatus.OK,
      contentType: "application/json",
      body: JSON.stringify({ success: true, data: current }),
    });
  };

  const base = `**/api/teams/${teamId}/subscription`;

  await page.route(base, (route) => handle(route, "/subscription"));
  await page.route(`${base}/plan`, (route) => handle(route, "/subscription/plan"));
  await page.route(`${base}/interval`, (route) => handle(route, "/subscription/interval"));
  await page.route(`${base}/pending`, (route) => handle(route, "/subscription/pending"));

  return {
    calls,
    set: (next) => {
      current = next;
    },
  };
}

interface PlanCheckoutMock {
  release: () => void;
}

async function mockPlanCheckout(
  page: Page,
  teamId: string,
  options: Readonly<{ hold?: boolean }> = {},
): Promise<PlanCheckoutMock> {
  let release = (): void => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });

  await page.route(`**/api/teams/${teamId}/subscription/checkout`, async (route) => {
    if (options.hold === true) {
      await held;
    }

    await route.fulfill({
      status: httpStatus.OK,
      contentType: "application/json",
      body: JSON.stringify({ success: true, data: { transactionId: CHECKOUT_TRANSACTION_ID } }),
    });
  });

  return { release };
}

async function mockRefusedPlanCheckout(
  page: Page,
  teamId: string,
  status: number,
  message: string,
): Promise<void> {
  await page.route(`**/api/teams/${teamId}/subscription/checkout`, (route) =>
    route.fulfill({
      status,
      contentType: "application/json",
      body: JSON.stringify({ success: false, message }),
    }),
  );
}

async function mockPaymentMethodLink(page: Page, teamId: string): Promise<void> {
  await page.route(`**/api/teams/${teamId}/subscription/payment-method`, (route) =>
    route.fulfill({
      status: httpStatus.OK,
      contentType: "application/json",
      body: JSON.stringify({ success: true, data: { url: PAYMENT_METHOD_URL } }),
    }),
  );
}

async function mockPaymentMethodPage(page: Page): Promise<void> {
  await page.route(PAYMENT_METHOD_URL, (route) =>
    route.fulfill({
      status: httpStatus.OK,
      contentType: "text/html",
      body: "<html lang='en'><body><h1>Paddle payment method</h1></body></html>",
    }),
  );
}

function planSection(page: Page): Locator {
  return page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Plan", exact: true, level: 5 }) })
    .filter({ hasNot: page.locator("section") });
}

function planMeta(section: Locator, items: ReadonlyArray<MetaLineItem>): Locator {
  return section.getByText(metaLinePattern(items));
}

function cardIn(scope: Locator, page: Page, label: string): Locator {
  return scope.locator("div:has(> dl)").filter({ has: page.getByText(label, { exact: true }) });
}

function planList(section: Locator): Locator {
  return section.getByRole("list", { name: "Plans", exact: true });
}

function planRow(page: Page, label: string): Locator {
  return planList(planSection(page))
    .getByRole("listitem")
    .filter({ has: page.getByText(label, { exact: true }) });
}

function startTrialButton(page: Page, label: string): Locator {
  return planRow(page, label).getByRole("button", { name: START_TRIAL, exact: true });
}

function subscribeButton(page: Page, label: string): Locator {
  return planRow(page, label).getByRole("button", { name: SUBSCRIBE, exact: true });
}

function cyclePrice(card: PlanCardExpectation, interval: BillingInterval): string {
  return interval === "year" ? card.annualPrice : card.price;
}

function planRowText(row: PlanRowExpectation): RegExp {
  const card = planCardExpectation(row.label);
  const hint = row.hint === undefined ? "" : `${escapeRegExp(row.hint)}\\s*`;
  const price = escapeRegExp(cyclePrice(card, row.interval ?? "month"));

  return new RegExp(
    `^${escapeRegExp(card.label)}.*${hint}${price}\\s*${escapeRegExp(row.action)}$`,
    "su",
  );
}

function everyPlanRow(row: Omit<PlanRowExpectation, "label">): ReadonlyArray<PlanRowExpectation> {
  return PLAN_CARDS.map((card) => ({ ...row, label: card.label }));
}

async function expectPlanRows(page: Page, rows: ReadonlyArray<PlanRowExpectation>): Promise<void> {
  const list = planList(planSection(page));

  await expect(
    list.getByRole("listitem"),
    "the plans should be one list, one row per plan, in rank order",
  ).toHaveText(rows.map(planRowText));
  await expect(list.getByRole("term"), "the per-plan limits table should be gone").toHaveCount(0);

  for (const row of rows) {
    if (row.hint === undefined) {
      await expect(
        planRow(page, row.label).getByText(/^Unavailable:/u),
        `${row.label} should show no reason line`,
      ).toHaveCount(0);
    }
  }
}

function billingCycleToggle(page: Page): Readonly<{ annual: Locator; monthly: Locator }> {
  const group = planSection(page).getByRole("radiogroup", { name: "Billing cycle" });

  return {
    annual: group.getByRole("radio", { name: /^Annual/u }),
    monthly: group.getByRole("radio", { name: "Monthly", exact: true }),
  };
}

function isTeamListRead(request: Request): boolean {
  return request.method() === "GET" && new URL(request.url()).pathname === "/api/teams";
}

function isBillingRead(request: Request, teamId: string): boolean {
  return (
    request.method() === "GET" && new URL(request.url()).pathname === `/api/teams/${teamId}/billing`
  );
}

function waitForCheckoutRequest(page: Page, teamId: string): Promise<Request> {
  return page.waitForRequest(
    (req) =>
      req.url().includes(`/teams/${teamId}/subscription/checkout`) && req.method() === "POST",
  );
}

function waitForIntervalRequest(page: Page, teamId: string): Promise<Request> {
  return page.waitForRequest(
    (req) =>
      req.url().includes(`/teams/${teamId}/subscription/interval`) && req.method() === "PATCH",
  );
}

async function expectCheckoutDialog(
  page: Page,
  card: PlanCardExpectation,
  interval: BillingInterval = "month",
): Promise<void> {
  const checkout = page.getByRole("dialog", { name: "Plan checkout" });

  await expect(
    checkout.getByRole("heading", { level: 4, name: "Start your 7-day trial" }),
  ).toBeVisible();
  await expect(checkout.getByRole("term")).toHaveText([
    "Selected plan",
    "Members",
    "Trial",
    "Due today",
    TRIAL_RENEWAL_TERMS[interval],
  ]);
  await expect(checkout.getByRole("definition")).toHaveText([
    card.label,
    card.members,
    "7 days",
    "$0",
    cyclePrice(card, interval),
  ]);
  await expect(checkout.getByText(trialCheckoutTerms(interval))).toBeVisible();
  await expect(checkout.getByRole("spinbutton")).toHaveCount(0);
  await expect(checkout.getByText(RETIRED_PLAN_COPY)).toHaveCount(0);
}

async function expectBilledTodayCheckoutDialog(
  page: Page,
  card: PlanCardExpectation,
  interval: BillingInterval,
): Promise<void> {
  const checkout = page.getByRole("dialog", { name: "Plan checkout" });

  await expect(
    checkout.getByRole("heading", { level: 4, name: `Subscribe to ${card.label}` }),
  ).toBeVisible();
  await expect(checkout.getByRole("heading", { name: "Start your 7-day trial" })).toHaveCount(0);
  await expect(checkout.getByRole("term")).toHaveText(["Selected plan", "Members", "Billed today"]);
  await expect(checkout.getByRole("definition")).toHaveText([
    card.label,
    card.members,
    cyclePrice(card, interval),
  ]);
  await expect(checkout.getByText(usedTrialCheckoutTerms(interval))).toBeVisible();
  await expect(checkout.getByText(/nothing is charged today/u)).toHaveCount(0);
}

function planCardExpectation(label: string): PlanCardExpectation {
  const card = PLAN_CARDS.find((candidate) => candidate.label === label);

  if (card === undefined) {
    throw new Error(`No plan card expectation for ${label}`);
  }

  return card;
}

test.describe("Team plan section — no subscription (authenticated, owner)", () => {
  test("opens checkout in a dialog at the plan's flat price, with a card-required 7-day trial", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-checkout");
    const teamId = await createTeam(apiRequest, "Plan Checkout Team", slug);

    try {
      await mockTeamPlan(page, teamId, teamPlanDto(null));
      await mockBillingAddress(page, teamId, SAVED_ADDRESS);
      await mockPlanCheckout(page, teamId);

      const startTrial = startTrialButton(page, "Team");
      const checkout = page.getByRole("dialog", { name: "Plan checkout" });

      await test.step("the owner opens billing for a team that never subscribed", async () => {
        await page.goto(routes.teamBilling(slug));
        await expectPlanRows(page, everyPlanRow({ action: START_TRIAL }));
        await expect(startTrial).toBeEnabled();
      });

      await test.step("the owner starts the Team trial", async () => {
        const checkoutRequest = waitForCheckoutRequest(page, teamId);
        await startTrial.click();
        expect((await checkoutRequest).postDataJSON()).toEqual({
          plan: "team",
          interval: "month",
        });

        await expectCheckoutDialog(page, planCardExpectation("Team"));
        await expect(
          checkout
            .getByRole("group", { name: "Payment details" })
            .locator("iframe")
            .or(checkout.getByText(CHECKOUT_UNAVAILABLE, { exact: true })),
          "the payment details should hold the Paddle frame or its unavailable message",
        ).toBeVisible();
        await expect(page).toHaveURL(new RegExp(`/${slug}/settings/billing$`));
      });

      await test.step("the owner closes checkout with Close", async () => {
        await checkout.getByRole("button", { name: "Close", exact: true }).click();
        await expect(checkout).toBeHidden();
        for (const card of PLAN_CARDS) {
          await expect(
            startTrialButton(page, card.label),
            "closing checkout should hand every plan button back",
          ).toBeEnabled();
        }
      });
    } finally {
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });

  test("switches the plan rows to annual prices and opens checkout on the annual price", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-annual");
    const teamId = await createTeam(apiRequest, "Plan Annual Team", slug);

    try {
      await mockTeamPlan(page, teamId, teamPlanDto(null));
      await mockBillingAddress(page, teamId, SAVED_ADDRESS);
      await mockPlanCheckout(page, teamId);

      const section = planSection(page);
      const cycle = billingCycleToggle(page);

      await test.step("the owner opens billing on the monthly cycle", async () => {
        await page.goto(routes.teamBilling(slug));
        await expect(section.getByText(TRIAL_INTRO, { exact: true })).toBeVisible();
        await expect(cycle.monthly).toBeChecked();
        await expect(cycle.annual).not.toBeChecked();
        await expect(cycle.annual).toContainText("2 months free");
      });

      await test.step("the owner switches to Annual", async () => {
        await cycle.annual.click();
        await expect(cycle.annual).toBeChecked();
        await expect(cycle.monthly).not.toBeChecked();
        await expectPlanRows(page, everyPlanRow({ action: START_TRIAL, interval: "year" }));
        await expect(
          planList(section).getByText(/\/mo\b/u),
          "no monthly price should remain on Annual",
        ).toHaveCount(0);
        for (const card of PLAN_CARDS) {
          await expect(startTrialButton(page, card.label)).toBeEnabled();
        }
      });

      await test.step("the owner flips the cycle back and forth by keyboard", async () => {
        await cycle.annual.press("ArrowLeft");
        await expect(cycle.monthly).toBeChecked();
        await expect(cycle.monthly).toBeFocused();
        await expect(planRow(page, "Team").getByText("$50/mo", { exact: true })).toBeVisible();
        await cycle.monthly.press("ArrowRight");
        await expect(cycle.annual).toBeChecked();
      });

      await test.step("the owner starts the annual Team trial", async () => {
        const checkoutRequest = waitForCheckoutRequest(page, teamId);
        await startTrialButton(page, "Team").click();
        expect((await checkoutRequest).postDataJSON()).toEqual({ plan: "team", interval: "year" });

        await expectCheckoutDialog(page, planCardExpectation("Team"), "year");
      });
    } finally {
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });

  test("offers an owner who used their trial each plan billed today, on either cycle", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-used-trial");
    const teamId = await createTeam(apiRequest, "Plan Used Trial Team", slug);

    try {
      await mockTeamPlan(page, teamId, teamPlanDto(null, { trialEligible: false }));
      await mockBillingAddress(page, teamId, SAVED_ADDRESS);
      await mockPlanCheckout(page, teamId);

      const section = planSection(page);

      await test.step("the owner opens billing", async () => {
        await page.goto(routes.teamBilling(slug));
        await expect(section.getByText(USED_TRIAL_INTRO, { exact: true })).toBeVisible();
        await expect(section.getByText(TRIAL_INTRO, { exact: true })).toHaveCount(0);
        await expectPlanRows(page, everyPlanRow({ action: SUBSCRIBE }));
        await expect(section.getByRole("button", { name: START_TRIAL, exact: true })).toHaveCount(
          0,
        );
        for (const card of PLAN_CARDS) {
          await expect(subscribeButton(page, card.label)).toBeEnabled();
        }
      });

      await test.step("the owner switches to Annual", async () => {
        await billingCycleToggle(page).annual.click();
        await expectPlanRows(page, everyPlanRow({ action: SUBSCRIBE, interval: "year" }));
      });

      await test.step("the owner subscribes to annual Team", async () => {
        const checkoutRequest = waitForCheckoutRequest(page, teamId);
        await subscribeButton(page, "Team").click();
        expect((await checkoutRequest).postDataJSON()).toEqual({ plan: "team", interval: "year" });

        await expectBilledTodayCheckoutDialog(page, planCardExpectation("Team"), "year");
      });
    } finally {
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });

  test("holds the picked row on 'Opening…' until its dialog is up, and freezes the others and the cycle", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-opening");
    const teamId = await createTeam(apiRequest, "Plan Opening Team", slug);

    try {
      await mockTeamPlan(page, teamId, teamPlanDto(null));
      await mockBillingAddress(page, teamId, SAVED_ADDRESS);
      const checkout = await mockPlanCheckout(page, teamId, { hold: true });
      const team = planRow(page, "Team");
      const cycle = billingCycleToggle(page);

      await page.goto(routes.teamBilling(slug));
      await expect(startTrialButton(page, "Team")).toBeEnabled();

      await test.step("the owner starts the Team trial while checkout is slow", async () => {
        await startTrialButton(page, "Team").click();

        await expect(team.getByRole("button", { name: OPENING, exact: true })).toBeDisabled();
        await expect(startTrialButton(page, "Solo")).toBeDisabled();
        await expect(startTrialButton(page, "Business")).toBeDisabled();
        await expect(cycle.monthly, "the cycle should freeze while checkout opens").toBeDisabled();
        await expect(cycle.annual).toBeDisabled();
        await expect(page.getByRole("heading", { name: "Start your 7-day trial" })).toHaveCount(0);
      });

      await test.step("the checkout request completes and its dialog opens", async () => {
        checkout.release();

        await expect(page.getByRole("heading", { name: "Start your 7-day trial" })).toBeVisible();
        await expect(team.getByRole("button", { name: OPENING, exact: true })).toHaveCount(0);
      });
    } finally {
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });

  test("says a refused checkout needs an address where it was clicked, and opens no dialog", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-refused");
    const teamId = await createTeam(apiRequest, "Plan Refused Team", slug);

    try {
      await mockTeamPlan(page, teamId, teamPlanDto(null));
      await mockBillingAddress(page, teamId, SAVED_ADDRESS);
      await mockRefusedPlanCheckout(page, teamId, 400, errors.BILLING_ADDRESS_REQUIRED);

      await page.goto(routes.teamBilling(slug));

      const startTrial = startTrialButton(page, "Solo");
      await expect(startTrial).toBeEnabled();

      await test.step("the owner starts the Solo trial and checkout asks for an address", async () => {
        await startTrial.click();

        await expect(
          page.getByRole("listitem").filter({ hasText: ADDRESS_REQUIRED_NOTICE }),
        ).toBeVisible();
        await expect(planSection(page).getByText(ADDRESS_REQUIRED_NOTICE)).toBeVisible();
        await expect(page.getByRole("heading", { name: "Start your 7-day trial" })).toHaveCount(0);
        for (const card of PLAN_CARDS) {
          await expect(startTrialButton(page, card.label)).toBeDisabled();
        }
      });
    } finally {
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });

  test("keeps each plan the team doesn't fit listed but disabled with its reason", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-cap");
    const teamId = await createTeam(apiRequest, "Plan Cap Team", slug);

    try {
      await mockBillingAddress(page, teamId, SAVED_ADDRESS);
      const plan = await mockTeamPlan(page, teamId, teamPlanDto(null, { memberCount: 2 }));

      await test.step("the owner of a two-member team opens billing", async () => {
        await page.goto(routes.teamBilling(slug));

        await expectPlanRows(page, [
          {
            action: START_TRIAL,
            hint: "Unavailable: this team has 2 members, and Solo allows 1 member.",
            label: "Solo",
          },
          { action: START_TRIAL, label: "Team" },
          { action: START_TRIAL, label: "Business" },
        ]);
        await expect(startTrialButton(page, "Solo")).toBeDisabled();
        await expect(startTrialButton(page, "Team")).toBeEnabled();
        await expect(startTrialButton(page, "Business")).toBeEnabled();
      });

      await test.step("the owner reopens billing once the team has six members", async () => {
        plan.set(teamPlanDto(null, { memberCount: 6 }));
        await page.reload();

        await expectPlanRows(page, [
          {
            action: START_TRIAL,
            hint: "Unavailable: this team has 6 members, and Solo allows 1 member.",
            label: "Solo",
          },
          {
            action: START_TRIAL,
            hint: "Unavailable: this team has 6 members, and Team allows 5 members.",
            label: "Team",
          },
          { action: START_TRIAL, label: "Business" },
        ]);
        await expect(startTrialButton(page, "Solo")).toBeDisabled();
        await expect(startTrialButton(page, "Team")).toBeDisabled();
        await expect(startTrialButton(page, "Business")).toBeEnabled();
      });
    } finally {
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });

  test("shows the plan error state while the address form keeps working when the plan fetch fails", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-error");
    const teamId = await createTeam(apiRequest, "Plan Error Team", slug);

    try {
      await test.step("the plan read fails", async () => {
        await page.route(`**/api/teams/${teamId}/subscription`, (route) =>
          route.fulfill({
            status: httpStatus.INTERNAL_SERVER_ERROR,
            contentType: "application/json",
            body: JSON.stringify({ success: false, message: "INTERNAL" }),
          }),
        );
      });

      await test.step("the owner opens the billing page", async () => {
        await page.goto(routes.teamBilling(slug));
      });

      await expect(
        page.getByText(/We couldn't load the plan for this team/u),
        "a failed plan read should show the plan error state",
      ).toBeVisible();
      await expect(
        page.getByLabel("Address line 1"),
        "the billing address form should still load from its own read",
      ).toBeVisible();
    } finally {
      await page.unroute(`**/api/teams/${teamId}/subscription`);
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });
});

test.describe("Team plan section — confirming a completed checkout (authenticated, owner)", () => {
  test("keeps re-reading the plan after checkout completes, then shows the live subscription and refreshes only the team list", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-confirming");
    const teamId = await createTeam(apiRequest, "Plan Confirming Team", slug);
    const section = planSection(page);
    const confirmingNotice = section.getByText(CHECKOUT_CONFIRMING_NOTICE, { exact: true });
    const planReads = recordRequests(page, (request) => isPlanRead(request, teamId));
    const billingReads = recordRequests(page, (request) => isBillingRead(request, teamId));

    try {
      await saveBillingAddressViaApi(apiRequest, teamId);
      await lapseTeamViaApi(apiRequest, teamId);
      await seedPlanActivationPending(page, teamId);

      await test.step("the owner opens billing on a canceled team while a completed checkout is confirming", async () => {
        await page.goto(routes.teamBilling(slug));
        await expect(
          confirmingNotice,
          "the pending checkout should outlive the page",
        ).toBeVisible();
        await expect(
          startTrialButton(page, "Business"),
          "a confirming checkout should hold the plan cards",
        ).toBeDisabled();
      });

      await test.step("the owner waits on the billing page", async () => {
        await expect
          .poll(() => planReads.length, "the page should read the plan again while it confirms")
          .toBeGreaterThan(1);
        await expect(confirmingNotice, "a canceled plan is still confirming").toBeVisible();
      });

      await test.step("the subscription goes live while the owner waits", async () => {
        await seedTeamSubscriptionViaApi(apiRequest, teamId, {
          status: "active",
          plan: "business",
        });
        const billingReadsBeforeLive = billingReads.length;
        const teamListRefresh = page.waitForResponse((response) =>
          isTeamListRead(response.request()),
        );
        await waitForPlanRead(page, teamId);
        await expect(
          section.getByText(planStatusLabels.active, { exact: true }),
          "the live subscription should replace checkout without a reload",
        ).toBeVisible();
        await expect(section.getByText("Business", { exact: true })).toBeVisible();
        await expect(confirmingNotice).toHaveCount(0);
        await expect(section.getByRole("button", { name: START_TRIAL, exact: true })).toHaveCount(
          0,
        );
        await teamListRefresh;
        expect(
          billingReads,
          "going live should refresh the team list without re-reading billing",
        ).toHaveLength(billingReadsBeforeLive);
      });
    } finally {
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });

  test("hands a canceled team's plan choice back under one delayed-confirmation warning once confirming outlasts two minutes", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-confirm-late");
    const teamId = await createTeam(apiRequest, "Plan Late Confirmation Team", slug);
    const section = planSection(page);
    const confirmingNotice = section.getByText(CHECKOUT_CONFIRMING_NOTICE, { exact: true });
    const delayedNotice = section.getByText(CHECKOUT_DELAYED_NOTICE, { exact: true });
    const choosePlanNotice = section.getByText(CANCELED_CHOOSE_PLAN_NOTICE);
    const warnings = section.getByRole("note", { name: "Warning", exact: true });
    const cycle = billingCycleToggle(page);

    try {
      await saveBillingAddressViaApi(apiRequest, teamId);
      await lapseTeamViaApi(apiRequest, teamId);
      await page.clock.install();
      await seedPlanActivationPending(page, teamId);

      await test.step("the owner opens billing on the canceled team while a checkout confirms", async () => {
        await page.goto(routes.teamBilling(slug));
        await expect(confirmingNotice).toBeVisible();
        await expect(
          cycle.annual,
          "a confirming checkout should hold the plan choice",
        ).toBeDisabled();
        await expect(
          choosePlanNotice,
          "a held plan choice should not be offered as one to make",
        ).toHaveCount(0);
        await expect(delayedNotice).toHaveCount(0);
      });

      await test.step("the owner waits past the two-minute confirmation window", async () => {
        await page.clock.fastForward(time.TWO_MINUTES);
        await expect(delayedNotice).toBeVisible();
        await expect(confirmingNotice).toHaveCount(0);
        await expect(
          cycle.annual,
          "a late confirmation should hand the plan choice back",
        ).toBeEnabled();
        await expect(warnings, "a late confirmation should raise one warning").toHaveCount(1);
      });

      await test.step("the owner reloads billing", async () => {
        await page.reload();
        await expect(delayedNotice, "the late confirmation should outlive the page").toBeVisible();
        await expect(cycle.annual).toBeEnabled();
        await expect(confirmingNotice).toHaveCount(0);
      });
    } finally {
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });
});

test.describe("Team plan section — subscribed (authenticated, owner)", () => {
  test("switches a monthly subscription to annual at once, naming what is charged today", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-to-annual");
    const teamId = await createTeam(apiRequest, "Plan To Annual Team", slug);

    try {
      const plan = await mockTeamPlan(page, teamId, teamPlanDto("team", { memberCount: 2 }));

      await page.goto(routes.teamBilling(slug));

      const section = planSection(page);
      await section.getByRole("button", { name: SWITCH_TO_ANNUAL_BUTTON }).click();

      const dialog = page.getByRole("dialog", { name: SWITCH_TO_ANNUAL_DIALOG });
      await expect(
        dialog.getByText(
          "Team switches to annual billing now. Charged today: $500, less credit for the unused " +
            "part of this month, plus tax. The next renewal is a year from today.",
        ),
      ).toBeVisible();

      plan.set(
        teamPlanDto("team", {
          memberCount: 2,
          billingInterval: "year",
          currentPeriodEnd: YEAR_END,
        }),
      );

      const patch = waitForIntervalRequest(page, teamId);
      await dialog.getByRole("button", { name: "Switch to annual", exact: true }).click();
      expect((await patch).postDataJSON()).toEqual({ interval: "year" });

      await expect(page.getByText("Switched to annual billing.", { exact: true })).toBeVisible();
      await expect(dialog).toBeHidden();
      await expect(
        planMeta(section, [`Renews ${YEAR_END_LABEL}`, "2 of 5 members"]),
        "the plan should renew a year out",
      ).toBeVisible();
      await expect(section.getByText("$500/yr", { exact: true })).toBeVisible();
      await expect(section.getByText("$50/mo", { exact: true })).toHaveCount(0);
      await expect(
        section.getByRole("button", { name: SWITCH_TO_MONTHLY_AT_RENEWAL }),
      ).toBeVisible();
      expect(plan.calls).toEqual(["PATCH /subscription/interval"]);
    } finally {
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });

  test("keeps monthly billing and says nothing changed when the annual charge fails", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-to-annual-fail");
    const teamId = await createTeam(apiRequest, "Plan To Annual Failed Team", slug);

    try {
      await mockTeamPlan(page, teamId, teamPlanDto("team", { memberCount: 2 }));
      await page.route(`**/api/teams/${teamId}/subscription/interval`, (route) =>
        route.fulfill({
          status: httpStatus.PAYMENT_REQUIRED,
          contentType: "application/json",
          body: JSON.stringify({ success: false, message: errors.PAYMENT_DECLINED }),
        }),
      );

      await page.goto(routes.teamBilling(slug));

      const section = planSection(page);
      await section.getByRole("button", { name: SWITCH_TO_ANNUAL_BUTTON }).click();

      const dialog = page.getByRole("dialog", { name: SWITCH_TO_ANNUAL_DIALOG });
      const confirm = dialog.getByRole("button", { name: "Switch to annual", exact: true });
      const patch = waitForIntervalRequest(page, teamId);
      await confirm.click();
      await patch;

      await expect(
        page.getByText(
          "Your card was declined, so the switch to annual billing didn't happen and nothing was " +
            "charged: this team stays on monthly billing. Update the payment method, then try " +
            "again.",
        ),
      ).toBeVisible();
      await expect(page.getByText("Switched to annual billing.")).toHaveCount(0);
      await expect(confirm).toBeEnabled();
      await expect(section.getByText("$50/mo", { exact: true })).toBeVisible();
      await expect(section.getByText("$500/yr", { exact: true })).toHaveCount(0);
    } finally {
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });

  test("says the card was declined when a trial converts before its annual switch is charged", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-trial-annual-declined");
    const teamId = await createTeam(apiRequest, "Plan Trial Annual Declined Team", slug);

    try {
      await mockTeamPlan(
        page,
        teamId,
        teamPlanDto("team", { status: "trialing", currentPeriodEnd: PERIOD_END }),
      );
      await page.route(`**/api/teams/${teamId}/subscription/interval`, (route) =>
        route.fulfill({
          status: httpStatus.PAYMENT_REQUIRED,
          contentType: "application/json",
          body: JSON.stringify({ success: false, message: errors.PAYMENT_DECLINED }),
        }),
      );

      await page.goto(routes.teamBilling(slug));

      const section = planSection(page);
      await section.getByRole("button", { name: SWITCH_TO_ANNUAL_BUTTON }).click();

      const dialog = page.getByRole("dialog", { name: "Switch to annual billing" });
      const confirm = dialog.getByRole("button", { name: "Switch to annual", exact: true });
      const patch = waitForIntervalRequest(page, teamId);
      await confirm.click();
      await patch;

      await expect(
        page.getByText(
          "Your card was declined, so the switch to annual billing didn't happen and nothing was " +
            "charged: this team stays on monthly billing. Update the payment method, then try " +
            "again.",
        ),
      ).toBeVisible();
      await expect(page.getByText(errors.PAYMENT_DECLINED, { exact: true })).toHaveCount(0);
      await expect(confirm).toBeEnabled();
      await expect(section.getByText("$50/mo", { exact: true })).toBeVisible();
    } finally {
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });

  test("says billing is unavailable, not that the card failed, when the annual switch hits an outage", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-to-annual-outage");
    const teamId = await createTeam(apiRequest, "Plan To Annual Outage Team", slug);

    try {
      await mockTeamPlan(page, teamId, teamPlanDto("team", { memberCount: 2 }));
      await page.route(`**/api/teams/${teamId}/subscription/interval`, (route) =>
        route.fulfill({
          status: httpStatus.BAD_GATEWAY,
          contentType: "application/json",
          body: JSON.stringify({ success: false, message: errors.INTERNAL_SERVER_ERROR }),
        }),
      );

      await page.goto(routes.teamBilling(slug));

      const section = planSection(page);
      await section.getByRole("button", { name: SWITCH_TO_ANNUAL_BUTTON }).click();

      const dialog = page.getByRole("dialog", { name: SWITCH_TO_ANNUAL_DIALOG });
      const patch = waitForIntervalRequest(page, teamId);
      await dialog.getByRole("button", { name: "Switch to annual", exact: true }).click();
      await patch;

      await expect(
        page.getByText("Billing is unavailable right now. Try again in a moment.", { exact: true }),
      ).toBeVisible();
      await expect(page.getByText("Your card was declined")).toHaveCount(0);
      await expect(section.getByText("$50/mo", { exact: true })).toBeVisible();
    } finally {
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });

  test("schedules the switch to monthly for the end of the paid year, and cancels it", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-to-monthly");
    const teamId = await createTeam(apiRequest, "Plan To Monthly Team", slug);
    const annual = teamPlanDto("team", { memberCount: 2, billingInterval: "year" });

    try {
      const plan = await mockTeamPlan(page, teamId, annual);

      await page.goto(routes.teamBilling(slug));

      const section = planSection(page);
      await section.getByRole("button", { name: SWITCH_TO_MONTHLY_AT_RENEWAL }).click();

      const dialog = page.getByRole("dialog", { name: SWITCH_TO_MONTHLY_AT_RENEWAL });
      await expect(
        dialog.getByText(
          `Annual billing continues until the paid year ends, on ${PERIOD_END_LABEL}. Then Team ` +
            "renews monthly at $50/mo. Nothing is charged today.",
        ),
      ).toBeVisible();

      plan.set(
        teamPlanDto("team", {
          memberCount: 2,
          billingInterval: "year",
          pendingChange: { plan: null, interval: "month", cancel: false, effectiveAt: PERIOD_END },
        }),
      );

      const patch = waitForIntervalRequest(page, teamId);
      await dialog.getByRole("button", { name: "Schedule switch", exact: true }).click();
      expect((await patch).postDataJSON()).toEqual({ interval: "month" });

      await expect(
        page.getByText(`Switch to monthly billing scheduled for ${PERIOD_END_LABEL}.`),
      ).toBeVisible();
      await expect(dialog).toBeHidden();
      await expect(
        section.getByText(`Switches to monthly billing on ${PERIOD_END_LABEL}`, { exact: true }),
      ).toBeVisible();
      await expect(
        section.getByText(
          "You keep annual billing until then. From that date, Team renews at $50/mo. Nothing " +
            "is charged today.",
        ),
      ).toBeVisible();
      await expect(section.getByText("$500/yr", { exact: true })).toBeVisible();
      await expect(section.getByRole("button", { name: SWITCH_TO_MONTHLY_AT_RENEWAL })).toHaveCount(
        0,
      );
      await expect(section.getByRole("button", { name: "Change plan" })).toBeHidden();
      await expect(section.getByRole("button", { name: "Cancel subscription" })).toBeHidden();

      plan.set(annual);

      await section.getByRole("button", { name: "Cancel this change" }).click();

      await expect(page.getByText("Pending change canceled.")).toBeVisible();
      await expect(
        section.getByText(`Switches to monthly billing on ${PERIOD_END_LABEL}`, { exact: true }),
      ).toBeHidden();
      await expect(
        section.getByRole("button", { name: SWITCH_TO_MONTHLY_AT_RENEWAL }),
      ).toBeVisible();
      expect(plan.calls).toEqual(["PATCH /subscription/interval", "DELETE /subscription/pending"]);
    } finally {
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });

  test("switches a trial's billing cycle both ways at once, at no charge, keeping the trial end", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-trial-cycle");
    const teamId = await createTeam(apiRequest, "Plan Trial Cycle Team", slug);

    try {
      const plan = await mockTeamPlan(
        page,
        teamId,
        teamPlanDto("team", { status: "trialing", currentPeriodEnd: TRIAL_END }),
      );
      const section = planSection(page);
      const trialMeta = planMeta(section, [
        `Trial ends ${TRIAL_END_LABEL}`,
        TRIAL_TIME_LEFT,
        "1 of 5 members",
      ]);

      await test.step("the owner opens billing on a monthly trial", async () => {
        await page.goto(routes.teamBilling(slug));
        await expect(trialMeta, "a trial should show its end and the time left").toBeVisible();
        await expect(section.getByText("$50/mo", { exact: true })).toBeVisible();
      });

      const toAnnual = page.getByRole("dialog", { name: "Switch to annual billing" });

      await test.step("the owner opens Switch to annual", async () => {
        await section.getByRole("button", { name: SWITCH_TO_ANNUAL_BUTTON }).click();
        await expect(
          toAnnual.getByText(
            `Annual billing applies immediately, at no charge. The trial still ends on ` +
              `${TRIAL_END_LABEL}, then Team renews at $500/yr.`,
          ),
        ).toBeVisible();
      });

      plan.set(
        teamPlanDto("team", {
          status: "trialing",
          billingInterval: "year",
          currentPeriodEnd: TRIAL_END,
        }),
      );

      await test.step("the owner confirms the switch to annual", async () => {
        const toAnnualPatch = waitForIntervalRequest(page, teamId);
        await toAnnual.getByRole("button", { name: "Switch to annual", exact: true }).click();
        expect((await toAnnualPatch).postDataJSON()).toEqual({ interval: "year" });

        await expect(
          page.getByText("Trial switched to annual billing. The trial end date is unchanged."),
        ).toBeVisible();
        await expect(section.getByText("$500/yr", { exact: true })).toBeVisible();
        await expect(trialMeta, "the trial end should not move").toBeVisible();
      });

      const toMonthly = page.getByRole("dialog", { name: "Switch to monthly billing" });

      await test.step("the owner opens Switch to monthly", async () => {
        await section.getByRole("button", { name: "Switch to monthly", exact: true }).click();
        await expect(
          toMonthly.getByText(
            `Monthly billing applies immediately, at no charge. The trial still ends on ` +
              `${TRIAL_END_LABEL}, then Team renews at $50/mo.`,
          ),
        ).toBeVisible();
      });

      plan.set(teamPlanDto("team", { status: "trialing", currentPeriodEnd: TRIAL_END }));

      await test.step("the owner confirms the switch to monthly", async () => {
        const toMonthlyPatch = waitForIntervalRequest(page, teamId);
        await toMonthly.getByRole("button", { name: "Switch to monthly", exact: true }).click();
        expect((await toMonthlyPatch).postDataJSON()).toEqual({ interval: "month" });

        await expect(
          page.getByText("Trial switched to monthly billing. The trial end date is unchanged."),
        ).toBeVisible();
        await expect(section.getByText("$50/mo", { exact: true })).toBeVisible();
        await expect(trialMeta, "the trial end should not move").toBeVisible();
      });
      await expect(section.getByRole("button", { name: "Cancel this change" })).toHaveCount(0);
      expect(plan.calls).toEqual(["PATCH /subscription/interval", "PATCH /subscription/interval"]);
    } finally {
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });

  test("upgrades immediately through the dialog's own confirmation step", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-upgrade");
    const teamId = await createTeam(apiRequest, "Plan Upgrade Team", slug);

    try {
      const plan = await mockTeamPlan(page, teamId, teamPlanDto("team", { memberCount: 2 }));
      const section = planSection(page);

      await test.step("the owner opens billing on an active monthly Team plan", async () => {
        await page.goto(routes.teamBilling(slug));

        await expect(section.getByText("Team", { exact: true })).toBeVisible();
        await expect(section.getByText("active", { exact: true })).toBeVisible();
        await expect(
          section.getByText("$50/mo", { exact: true }),
          "the price should show once, in the price stack",
        ).toHaveCount(1);
        await expect(
          planMeta(section, [`Renews ${PERIOD_END_LABEL}`, "2 of 5 members"]),
          "the plan's meta line should hold the renewal date and member count",
        ).toBeVisible();
        await expect(
          section.getByRole("button", { name: "Change plan", exact: true }),
        ).toBeEnabled();
        await expect(
          section.getByRole("button", { name: /^Switch to annual\s*2 months free$/u }),
          "the annual switch should carry its 2 months free badge",
        ).toBeEnabled();
        await expect(
          section.getByRole("button", { name: "Update payment method", exact: true }),
        ).toBeEnabled();
        await expect(section.getByRole("button", { name: "Cancel subscription" })).toBeEnabled();
        await expect(
          section.getByRole("link", { name: "Contact", exact: true }),
          "the Enterprise line should not show under the plan card",
        ).toHaveCount(0);
      });

      await test.step("the owner hovers each plan action for its explanation", async () => {
        await expectHint(page, section.getByRole("button", { name: "Change plan", exact: true }));
        await expectHint(page, section.getByRole("button", { name: SWITCH_TO_ANNUAL_BUTTON }));
        await expectHint(
          page,
          section.getByRole("button", { name: "Update payment method", exact: true }),
        );
      });

      await test.step("the owner focuses Change plan", async () => {
        await section.getByRole("button", { name: "Change plan", exact: true }).focus();
        await expect(tooltip(page), "focus should show the hint too").toBeVisible();
        await page.keyboard.press("Escape");
        await expect(tooltip(page)).toHaveCount(0);
      });

      const dialog = page.getByRole("dialog");
      const business = cardIn(dialog, page, "Business");

      await test.step("the owner opens Change plan", async () => {
        await section.getByRole("button", { name: "Change plan" }).click();

        await expect(
          dialog.getByRole("link", { name: "Contact", exact: true }),
          "the dialog should end with the Enterprise contact link",
        ).toHaveAttribute("href", `mailto:${emails.sales}`);
        await expect(dialog).toHaveAccessibleName("Change plan");
        await expect(dialog.getByRole("heading", { level: 4, name: "Change plan" })).toBeVisible();
        await expect(
          dialog.getByRole("button", { name: "Close", exact: true }),
          "the cards stage should close only through its close button",
        ).toHaveCount(1);

        await expect(
          cardIn(dialog, page, "Team").getByRole("button", { name: "Current plan" }),
        ).toBeDisabled();

        const solo = cardIn(dialog, page, "Solo");
        await expect(solo.getByRole("button", { name: "Downgrade", exact: true })).toBeDisabled();
        await expect(
          solo.getByText("Unavailable: this team has 2 members, and Solo allows 1 member."),
        ).toBeVisible();

        await expect(
          business.getByText("Applies now, prorated for the rest of this billing cycle."),
        ).toBeVisible();
      });

      await test.step("the owner picks Upgrade on Business, then goes Back", async () => {
        await business.getByRole("button", { name: "Upgrade", exact: true }).click();
        await expect(
          dialog.getByRole("heading", { level: 4, name: "Upgrade to Business" }),
        ).toBeVisible();

        await dialog.getByRole("button", { name: "Back", exact: true }).click();
        await expect(dialog.getByRole("heading", { level: 4, name: "Change plan" })).toBeVisible();
        await expect(business.getByRole("button", { name: "Upgrade", exact: true })).toBeEnabled();
        expect(plan.calls, "going back should change nothing").toEqual([]);
      });

      await test.step("the owner picks Upgrade on Business again", async () => {
        await business.getByRole("button", { name: "Upgrade", exact: true }).click();

        await expect(
          dialog.getByRole("heading", { level: 4, name: "Upgrade to Business" }),
        ).toBeVisible();
        await expect(
          dialog.getByText(
            "Business starts immediately. The prorated difference for the rest of this billing " +
              "cycle is charged now, then $200/mo.",
          ),
        ).toBeVisible();
        await expect(dialog.getByRole("term")).toHaveText([
          "Current plan",
          "New plan",
          "Flat team price",
        ]);
        await expect(dialog.getByRole("definition")).toHaveText(["Team", "Business", "$200/mo"]);
      });

      plan.set(teamPlanDto("business", { memberCount: 2 }));

      const patch = page.waitForRequest(
        (req) =>
          req.url().includes(`/teams/${teamId}/subscription/plan`) && req.method() === "PATCH",
      );
      await dialog.getByRole("button", { name: "Upgrade to Business" }).click();
      expect((await patch).postDataJSON()).toEqual({ plan: "business" });

      await expect(page.getByText("Upgraded to Business.")).toBeVisible();
      await expect(
        page.getByRole("heading", { level: 4, name: "Upgrade to Business" }),
      ).toBeHidden();
      await expect(planSection(page).getByText("Business", { exact: true })).toBeVisible();
      await expect(
        planMeta(planSection(page), [`Renews ${PERIOD_END_LABEL}`, "2 of 25 members"]),
      ).toBeVisible();
      expect(plan.calls).toEqual(["PATCH /subscription/plan"]);
    } finally {
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });

  test("keeps the plan and says the card was declined when the upgrade charge is refused", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-upgrade-declined");
    const teamId = await createTeam(apiRequest, "Plan Upgrade Declined Team", slug);

    try {
      await mockTeamPlan(page, teamId, teamPlanDto("team", { memberCount: 2 }));
      await page.route(`**/api/teams/${teamId}/subscription/plan`, (route) =>
        route.fulfill({
          status: httpStatus.PAYMENT_REQUIRED,
          contentType: "application/json",
          body: JSON.stringify({ success: false, message: errors.PAYMENT_DECLINED }),
        }),
      );

      await page.goto(routes.teamBilling(slug));

      await planSection(page).getByRole("button", { name: "Change plan" }).click();

      const dialog = page.getByRole("dialog");
      await cardIn(dialog, page, "Business")
        .getByRole("button", { name: "Upgrade", exact: true })
        .click();

      const confirm = dialog.getByRole("button", { name: "Upgrade to Business" });
      const patch = page.waitForRequest(
        (req) =>
          req.url().includes(`/teams/${teamId}/subscription/plan`) && req.method() === "PATCH",
      );
      await confirm.click();
      expect((await patch).postDataJSON()).toEqual({ plan: "business" });

      await expect(
        page.getByText(
          "Your card was declined, so nothing changed and nothing was charged. Update the " +
            "payment method, then try again.",
        ),
      ).toBeVisible();
      await expect(page.getByText("Upgraded to Business.")).toHaveCount(0);
      await expect(confirm).toBeEnabled();
      await expect(planSection(page).getByText("Team", { exact: true })).toBeVisible();
      await expect(planSection(page).getByText("Business", { exact: true })).toHaveCount(0);
    } finally {
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });

  test("schedules a downgrade the team fits for the period end and says so before confirming", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-downgrade");
    const teamId = await createTeam(apiRequest, "Plan Downgrade Team", slug);

    try {
      const plan = await mockTeamPlan(page, teamId, teamPlanDto("business", { memberCount: 2 }));

      await page.goto(routes.teamBilling(slug));

      await planSection(page).getByRole("button", { name: "Change plan" }).click();

      const dialog = page.getByRole("dialog");
      const solo = cardIn(dialog, page, "Solo");
      await expect(solo.getByRole("button", { name: "Downgrade", exact: true })).toBeDisabled();
      await expect(
        solo.getByText("Unavailable: this team has 2 members, and Solo allows 1 member."),
      ).toBeVisible();

      const team = cardIn(dialog, page, "Team");
      await expect(
        team.getByText(`Applies on ${PERIOD_END_LABEL}, at the end of this billing cycle.`),
      ).toBeVisible();
      await team.getByRole("button", { name: "Downgrade", exact: true }).click();

      await expect(
        dialog.getByRole("heading", { level: 4, name: "Downgrade to Team" }),
      ).toBeVisible();
      await expect(
        dialog.getByText(
          `Team takes effect at the next billing cycle, on ${PERIOD_END_LABEL}. You keep ` +
            "Business until then, but the team can't grow past Team's limits. Nothing is charged " +
            "today.",
        ),
      ).toBeVisible();

      plan.set(
        teamPlanDto("business", {
          memberCount: 2,
          pendingChange: {
            plan: "team",
            interval: null,
            cancel: false,
            effectiveAt: PERIOD_END,
          },
        }),
      );

      const patch = page.waitForRequest(
        (req) =>
          req.url().includes(`/teams/${teamId}/subscription/plan`) && req.method() === "PATCH",
      );
      await dialog.getByRole("button", { name: "Schedule downgrade" }).click();
      expect((await patch).postDataJSON()).toEqual({ plan: "team" });

      await expect(
        page.getByText("Downgrade to Team scheduled for the next billing cycle."),
      ).toBeVisible();
      await expect(planSection(page).getByText("Downgrade to Team", { exact: true })).toBeVisible();
    } finally {
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });

  test("refuses a downgrade the team has outgrown, with the plan's own reason", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-downgrade-fit");
    const teamId = await createTeam(apiRequest, "Plan Downgrade Fit Team", slug);

    try {
      await mockTeamPlan(page, teamId, teamPlanDto("business", { memberCount: 6 }));

      await page.goto(routes.teamBilling(slug));

      await planSection(page).getByRole("button", { name: "Change plan" }).click();

      const dialog = page.getByRole("dialog");
      await expect(dialog.getByRole("heading", { level: 4, name: "Change plan" })).toBeVisible();

      const solo = cardIn(dialog, page, "Solo");
      await expect(solo.getByRole("button", { name: "Downgrade", exact: true })).toBeDisabled();
      await expect(
        solo.getByText("Unavailable: this team has 6 members, and Solo allows 1 member."),
      ).toBeVisible();

      const team = cardIn(dialog, page, "Team");
      await expect(team.getByRole("button", { name: "Downgrade", exact: true })).toBeDisabled();
      await expect(
        team.getByText("Unavailable: this team has 6 members, and Team allows 5 members."),
      ).toBeVisible();
      await expect(
        cardIn(dialog, page, "Business").getByRole("button", { name: "Current plan" }),
      ).toBeDisabled();

      await test.step("the owner closes the dialog with Close", async () => {
        await dialog.getByRole("button", { name: "Close", exact: true }).click();
        await expect(dialog).toBeHidden();
      });

      await test.step("the owner reopens Change plan and dismisses it with Escape", async () => {
        await planSection(page).getByRole("button", { name: "Change plan" }).click();
        await expect(dialog.getByRole("heading", { level: 4, name: "Change plan" })).toBeVisible();

        await page.keyboard.press("Escape");
        await expect(dialog).toBeHidden();
      });
    } finally {
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });

  test("refuses a downgrade the members fit while pending invites take the team past it, and says to revoke one", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-downgrade-invites");
    const teamId = await createTeam(apiRequest, "Plan Downgrade Invites Team", slug);

    try {
      await mockTeamPlan(page, teamId, teamPlanDto("business", { memberCount: 2 }));
      await page.route(`**/api/teams/${teamId}/subscription/plan`, (route) =>
        route.fulfill({
          status: httpStatus.CONFLICT,
          contentType: "application/json",
          body: JSON.stringify({ success: false, message: errors.PLAN_MEMBER_CAP_EXCEEDED }),
        }),
      );

      await page.goto(routes.teamBilling(slug));

      await planSection(page).getByRole("button", { name: "Change plan" }).click();

      const dialog = page.getByRole("dialog");
      await cardIn(dialog, page, "Team")
        .getByRole("button", { name: "Downgrade", exact: true })
        .click();

      const patch = page.waitForRequest(
        (req) =>
          req.url().includes(`/teams/${teamId}/subscription/plan`) && req.method() === "PATCH",
      );
      await dialog.getByRole("button", { name: "Schedule downgrade" }).click();
      expect((await patch).postDataJSON()).toEqual({ plan: "team" });

      await expect(page.getByText(INVITE_OVERFLOW_MESSAGE, { exact: true })).toBeVisible();
      await expect(
        page.getByText("Downgrade to Team scheduled for the next billing cycle."),
      ).toHaveCount(0);
      await expect(
        planSection(page).getByRole("button", { name: "Cancel this change" }),
      ).toHaveCount(0);
    } finally {
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });

  test("hides every plan and cancel control while a change is pending, and clears it", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-pending");
    const teamId = await createTeam(apiRequest, "Plan Pending Team", slug);

    try {
      const plan = await mockTeamPlan(
        page,
        teamId,
        teamPlanDto("business", {
          memberCount: 2,
          pendingChange: { plan: "team", interval: null, cancel: false, effectiveAt: PERIOD_END },
        }),
      );

      await page.goto(routes.teamBilling(slug));

      const section = planSection(page);
      await expect(section.getByText("Downgrade to Team", { exact: true })).toBeVisible();
      await expect(
        section.getByText(
          `Takes effect at the next billing cycle, on ${PERIOD_END_LABEL}. You keep Business ` +
            "until then, but the team can't grow past Team's limits.",
        ),
      ).toBeVisible();

      await expect(section.getByRole("button", { name: "Change plan" })).toBeHidden();
      await expect(section.getByRole("button", { name: "Cancel subscription" })).toBeHidden();
      await expect(section.getByRole("button", { name: SWITCH_TO_ANNUAL_BUTTON })).toHaveCount(0);
      await expect(section.getByRole("button", { name: "Update payment method" })).toBeVisible();

      plan.set(teamPlanDto("business", { memberCount: 2 }));

      await section.getByRole("button", { name: "Cancel this change" }).click();

      await expect(page.getByText("Pending change canceled.")).toBeVisible();
      await expect(section.getByText("Downgrade to Team", { exact: true })).toBeHidden();
      await expect(section.getByText(DOWNGRADE_HOLD_COPY)).toHaveCount(0);
      await expect(section.getByRole("button", { name: SWITCH_TO_ANNUAL_BUTTON })).toBeVisible();
      await expect(section.getByRole("button", { name: "Change plan" })).toBeVisible();
      await expect(section.getByRole("button", { name: "Cancel subscription" })).toBeVisible();
      expect(plan.calls).toEqual(["DELETE /subscription/pending"]);
    } finally {
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });

  test("switches plans during a trial immediately without changing its end or charging today", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-trial-plan");
    const teamId = await createTeam(apiRequest, "Plan Trial Change Team", slug);

    try {
      const plan = await mockTeamPlan(
        page,
        teamId,
        teamPlanDto("solo", { status: "trialing", currentPeriodEnd: TRIAL_END }),
      );

      await page.goto(routes.teamBilling(slug));

      const section = planSection(page);
      const trialMeta = planMeta(section, [
        `Trial ends ${TRIAL_END_LABEL}`,
        TRIAL_TIME_LEFT,
        "1 of 1 members",
      ]);
      await expect(trialMeta, "a trial should show its end and the time left").toBeVisible();
      await expectHint(page, section.getByRole("button", { name: "Change plan", exact: true }));
      await section.getByRole("button", { name: "Change plan" }).click();

      const changeDialog = page.getByRole("dialog");
      for (const label of ["Team", "Business"]) {
        await expect(
          cardIn(changeDialog, page, label).getByText("Applies now. No charge during the trial."),
        ).toBeVisible();
      }
      await cardIn(changeDialog, page, "Team")
        .getByRole("button", { name: "Upgrade", exact: true })
        .click();

      const dialog = page.getByRole("dialog", { name: "Switch to Team" });
      await expect(
        dialog.getByText(
          `Team and its limits apply immediately, at no charge. The trial still ends on ` +
            `${TRIAL_END_LABEL}, then renewal is $50/mo.`,
        ),
      ).toBeVisible();

      plan.set(teamPlanDto("team", { status: "trialing", currentPeriodEnd: TRIAL_END }));

      const patch = page.waitForRequest(
        (request) =>
          request.url().includes(`/teams/${teamId}/subscription/plan`) &&
          request.method() === "PATCH",
      );
      await dialog.getByRole("button", { name: "Switch to Team" }).click();
      expect((await patch).postDataJSON()).toEqual({ plan: "team" });

      await expect(
        page.getByText("Trial switched to Team. The trial end date is unchanged."),
      ).toBeVisible();
      await expect(section.getByText("Team", { exact: true })).toBeVisible();
      await expect(
        planMeta(section, [`Trial ends ${TRIAL_END_LABEL}`, TRIAL_TIME_LEFT, "1 of 5 members"]),
        "the switch should keep the trial end",
      ).toBeVisible();
    } finally {
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });

  test("schedules trial cancellation for the original end with no renewal charge", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-trial-cancel");
    const teamId = await createTeam(apiRequest, "Plan Trial Cancel Team", slug);

    try {
      const plan = await mockTeamPlan(
        page,
        teamId,
        teamPlanDto("team", { status: "trialing", currentPeriodEnd: TRIAL_END }),
      );

      await page.goto(routes.teamBilling(slug));

      const section = planSection(page);
      await section.getByRole("button", { name: "Cancel subscription" }).click();

      const dialog = page.getByRole("dialog", { name: "Cancel renewal after the trial" });
      await expect(
        dialog.getByText(
          `Team remains available until the trial ends, on ${TRIAL_END_LABEL}. There is no ` +
            `renewal charge. Team access becomes restricted once the cancellation is confirmed.`,
        ),
      ).toBeVisible();

      plan.set(
        teamPlanDto("team", {
          status: "trialing",
          currentPeriodEnd: TRIAL_END,
          pendingChange: {
            plan: null,
            interval: null,
            cancel: true,
            effectiveAt: TRIAL_END,
          },
        }),
      );

      await dialog.getByRole("button", { name: "Cancel trial renewal" }).click();
      await expect(
        page.getByText("Trial renewal canceled. Access continues until the trial ends."),
      ).toBeVisible();
      await expect(
        section.getByText(
          `The trial ends on ${TRIAL_END_LABEL} and team access becomes restricted. There is ` +
            `no renewal charge.`,
        ),
      ).toBeVisible();
      await expect(section.getByRole("button", { name: "Keep subscription" })).toBeVisible();
      await expect(
        planMeta(section, [`Access ends on ${TRIAL_END_LABEL}`, TRIAL_TIME_LEFT, "1 of 5 members"]),
        "a canceled trial should show when access ends and the time left",
      ).toBeVisible();
    } finally {
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });

  test("offers a canceled team every plan again as one row each, through a new 7-day trial", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-reactivate");
    const teamId = await createTeam(apiRequest, "Plan Reactivation Team", slug);

    try {
      await mockBillingAddress(page, teamId, SAVED_ADDRESS);
      await mockTeamPlan(
        page,
        teamId,
        teamPlanDto("team", { accessState: "restricted", status: "canceled" }),
      );
      await mockPlanCheckout(page, teamId);

      const section = planSection(page);

      await test.step("the owner of the restricted team opens billing", async () => {
        await page.goto(routes.teamBilling(slug));

        await expect(
          section.getByText(
            "This subscription is canceled and team access is restricted. Choose a plan below " +
              "to start a new subscription.",
          ),
        ).toBeVisible();
        await expect(section.getByText("canceled", { exact: true })).toBeVisible();
        await expect(billingCycleToggle(page).monthly).toBeChecked();
        await expectPlanRows(page, everyPlanRow({ action: START_TRIAL }));
        await expect(section.getByText(ENTERPRISE_ROW, { exact: true })).toBeVisible();
        await expect(section.getByText(RETIRED_PLAN_COPY)).toHaveCount(0);
        for (const card of PLAN_CARDS) {
          await expect(startTrialButton(page, card.label)).toBeEnabled();
        }
      });

      await test.step("the owner starts the Business trial", async () => {
        const checkoutRequest = waitForCheckoutRequest(page, teamId);
        await startTrialButton(page, "Business").click();
        expect((await checkoutRequest).postDataJSON()).toEqual({
          plan: "business",
          interval: "month",
        });

        await expectCheckoutDialog(page, planCardExpectation("Business"));
      });
    } finally {
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });

  test("reactivates a canceled team whose owner used their trial with a plan billed at once", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-reactivate-paid");
    const teamId = await createTeam(apiRequest, "Plan Paid Reactivation Team", slug);

    try {
      await mockBillingAddress(page, teamId, SAVED_ADDRESS);
      await mockTeamPlan(
        page,
        teamId,
        teamPlanDto("team", {
          accessState: "restricted",
          status: "canceled",
          trialEligible: false,
        }),
      );
      await mockPlanCheckout(page, teamId);

      const section = planSection(page);

      await test.step("the owner of the restricted team opens billing", async () => {
        await page.goto(routes.teamBilling(slug));

        await expect(
          section.getByText(
            "This subscription is canceled and team access is restricted. Choose a plan below " +
              "to reactivate it. Reactivating bills the plan at once, with no new trial.",
          ),
        ).toBeVisible();
        await expect(section.getByText(USED_TRIAL_INTRO, { exact: true })).toBeVisible();
        await expectPlanRows(page, everyPlanRow({ action: SUBSCRIBE }));
        await expect(section.getByRole("button", { name: START_TRIAL, exact: true })).toHaveCount(
          0,
        );
        for (const card of PLAN_CARDS) {
          await expect(subscribeButton(page, card.label)).toBeEnabled();
        }
      });

      await test.step("the owner subscribes to Business", async () => {
        const checkoutRequest = waitForCheckoutRequest(page, teamId);
        await subscribeButton(page, "Business").click();
        expect((await checkoutRequest).postDataJSON()).toEqual({
          plan: "business",
          interval: "month",
        });

        await expectBilledTodayCheckoutDialog(page, planCardExpectation("Business"), "month");
      });
    } finally {
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });

  test("mints a fresh payment-method link and sends this tab to it, never a second one", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-card");
    const teamId = await createTeam(apiRequest, "Plan Card Team", slug);

    try {
      await mockTeamPlan(page, teamId, teamPlanDto("team", { memberCount: 2 }));
      await mockPaymentMethodLink(page, teamId);
      await mockPaymentMethodPage(page);

      const opened: Array<Page> = [];
      page.context().on("page", (extra) => opened.push(extra));

      await page.goto(routes.teamBilling(slug));

      const request = page.waitForRequest(
        (req) =>
          req.url().includes(`/teams/${teamId}/subscription/payment-method`) &&
          req.method() === "POST",
      );
      await planSection(page).getByRole("button", { name: "Update payment method" }).click();
      await request;

      await page.waitForURL(PAYMENT_METHOD_URL);
      await expect(page.getByRole("heading", { name: "Paddle payment method" })).toBeVisible();

      expect(opened).toHaveLength(0);
      expect(page.context().pages()).toHaveLength(1);
    } finally {
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });

  test("stays put and names who can fix it when the provider refuses this owner's card", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-card-404");
    const teamId = await createTeam(apiRequest, "Plan Card Refused Team", slug);

    try {
      await mockTeamPlan(page, teamId, teamPlanDto("team", { memberCount: 2 }));
      await page.route(`**/api/teams/${teamId}/subscription/payment-method`, (route) =>
        route.fulfill({
          status: httpStatus.NOT_FOUND,
          contentType: "application/json",
          body: JSON.stringify({ success: false, message: errors.NOT_FOUND }),
        }),
      );

      const opened: Array<Page> = [];
      page.context().on("page", (extra) => opened.push(extra));

      await page.goto(routes.teamBilling(slug));

      const button = planSection(page).getByRole("button", { name: "Update payment method" });
      await button.click();

      await expect(page.getByText(PAYMENT_METHOD_WRONG_ACCOUNT_MESSAGE)).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`${routes.teamBilling(slug)}$`));
      await expect(button).toBeEnabled();
      expect(opened).toHaveLength(0);
    } finally {
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });

  test("stays put and sends the owner to support when the subscription was paused before its card could change", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-card-paused");
    const teamId = await createTeam(apiRequest, "Plan Card Paused Team", slug);

    try {
      await mockTeamPlan(page, teamId, teamPlanDto("team", { memberCount: 2 }));
      await page.route(`**/api/teams/${teamId}/subscription/payment-method`, (route) =>
        route.fulfill({
          status: httpStatus.CONFLICT,
          contentType: "application/json",
          body: JSON.stringify({ success: false, message: errors.CONFLICT }),
        }),
      );

      const opened: Array<Page> = [];
      page.context().on("page", (extra) => opened.push(extra));

      await page.goto(routes.teamBilling(slug));

      const button = planSection(page).getByRole("button", { name: "Update payment method" });
      await button.click();

      await expect(page.getByText(PAYMENT_METHOD_PAUSED_MESSAGE, { exact: true })).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`${routes.teamBilling(slug)}$`));
      await expect(button).toBeEnabled();
      expect(opened).toHaveLength(0);
    } finally {
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });

  test("keeps a past-due team's card updatable with normal access, then a paused one restricted with no plan, card or cancel action", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tp-status");
    const teamId = await createTeam(apiRequest, "Plan Status Team", slug);
    const section = planSection(page);
    const statusNotice = section.getByRole("note", { name: "Warning", exact: true });
    const supportLink = section.getByRole("link", { name: emails.support, exact: true });
    const reactivate = page.getByRole("link", { name: "Reactivate team", exact: true });

    try {
      await test.step("the owner opens billing after a renewal charge failed", async () => {
        await seedTeamSubscriptionViaApi(apiRequest, teamId, { status: "past_due", plan: "team" });
        await page.goto(routes.teamBilling(slug));
        await expect(section.getByText(planStatusLabels.past_due, { exact: true })).toBeVisible();
        await expect(statusNotice, "a past-due team should be warned").toBeVisible();
        await expect(
          section.getByRole("button", { name: "Update payment method", exact: true }),
          "a past-due owner should be able to fix the card",
        ).toBeVisible();
        await expect(reactivate, "a past-due team should keep normal access").toHaveCount(0);
        await expect(supportLink, "only a paused team is sent to support").toHaveCount(0);
      });

      await test.step("the owner opens billing after the subscription was paused", async () => {
        await seedTeamSubscriptionViaApi(apiRequest, teamId, { status: "paused", plan: "team" });
        await page.reload();
        await expect(section.getByText(planStatusLabels.paused, { exact: true })).toBeVisible();
        await expect(
          statusNotice.getByRole("link", { name: emails.support, exact: true }),
          "a paused team should be warned and sent to support",
        ).toHaveAttribute("href", `mailto:${emails.support}`);
        await expect(reactivate, "a paused team should be restricted").toBeVisible();
        await expect(
          section.getByRole("button", {
            name: /^(?:Update payment method|Change plan|Cancel subscription)$/u,
          }),
          "a paused subscription should offer no card, plan or cancel action",
        ).toHaveCount(0);
      });
    } finally {
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });
});

test.describe("Team plan section — subscribed (authenticated, admin)", () => {
  test("shows an admin who can't manage the plan its trial end and time left, with no plan actions", async ({
    apiRequest,
    browser,
  }) => {
    const slug = uniqueSlug("tp-admin");
    const teamId = await createTeam(apiRequest, "Plan Admin Team", slug);
    let mate: Teammate | undefined;
    let mateContext: BrowserContext | undefined;

    try {
      await seedTeamSubscriptionViaApi(apiRequest, teamId, { status: "trialing", plan: "team" });
      const planRead = await apiRequest.get(`/api/teams/${teamId}/subscription`);
      expect(planRead.ok(), `reading the plan failed: ${await planRead.text()}`).toBe(true);
      const trialEnd = TeamPlanResponseSchema.parse(await planRead.json()).data.currentPeriodEnd;
      if (trialEnd === null) {
        throw new Error("a seeded trial should have an end");
      }
      const teammate = await addTeammate(apiRequest, teamId);
      mate = teammate;
      await setTeammateRole(apiRequest, teamId, teammate, "admin");
      mateContext = await browser.newContext({
        baseURL: webOrigin,
        storageState: await teammate.apiRequest.storageState(),
      });
      await seedConsentCookie(mateContext);
      const matePage = await mateContext.newPage();
      const section = planSection(matePage);

      await test.step("the admin opens billing for the trialing team", async () => {
        await matePage.goto(routes.teamBilling(slug));
        await expect(section.getByText(planStatusLabels.trialing, { exact: true })).toBeVisible();
        await expect(
          planMeta(section, [
            `Trial ends ${calendarDateText(trialEnd)}`,
            /\d+ days left/u,
            "2 of 5 members",
          ]),
          "a trial should show its end, the time left and the member count",
        ).toBeVisible();
        await expect(
          section.getByRole("button", { name: PLAN_ACTION_BUTTON }),
          "an admin who can't manage the plan should see no plan actions",
        ).toHaveCount(0);
      });
    } finally {
      await mateContext?.close();
      await mate?.apiRequest.dispose();
      await deleteTeamIfPresent(apiRequest, teamId);
    }
  });
});

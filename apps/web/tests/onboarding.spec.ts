import type {
  BillingInterval,
  OnboardingStep,
  SelfServeTeamPlanKey,
} from "@automark/shared/constants";
import { e2e, httpStatus, planLimits, routes, time } from "@automark/shared/constants";
import {
  BillingResponseSchema,
  TeamListResponseSchema,
  TeamResponseSchema,
  TeamSuggestionResponseSchema,
  type BillingAddressDto,
  type TeamDto,
  type TeamPlanDto,
} from "@automark/shared/dtos";
import type { APIRequestContext, BrowserContext, Locator, Page, Request } from "@playwright/test";
import { apiBaseUrl, expect, test, webOrigin } from "./fixtures";
import { recordMainFrameUrls } from "./support/page-data";
import { teamSwitcherButton, teamSwitcherRow } from "./support/sidebar";
import {
  createSubjectTeam,
  disposeSubjects,
  openSubjectPage,
  signUpSubject,
  subjectTag,
  waitPastCreatedSecond,
  type Subject,
} from "./support/subject";
import type { ActiveTeam } from "./support/team";
import { seedPlanActivationPending, seedTeamSubscriptionViaApi } from "./support/team-subscription";
import { uniqueSlug, uniqueSuffix } from "./support/unique";

const SLUG_PREFIX = "onb";
const FREE_MAIL_DOMAIN = "gmail.com";
const RESTRICTED_FIXTURE_ACCESS = "restricted";

const SAVED_ADDRESS: BillingAddressDto = {
  id: "00000000-0000-0000-0000-0000000000c1",
  name: "Onboarding Owner",
  country: "US",
  line1: "500 Terry A Francois Blvd",
  line2: null,
  city: "San Francisco",
  state: "CA",
  postalCode: "94158",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const START_TRIAL = "Start 7-day trial";
const SUBSCRIBE = "Subscribe";
const CHECKOUT_HEADING = "Start your 7-day trial";
const PLAN_STEP_DESCRIPTION =
  "Each plan is free for 7 days. A card is required; nothing is charged today.";
const USED_TRIAL_PLAN_STEP_DESCRIPTION =
  "Each owner gets one 7-day trial, and this team's owner has used it. The plan you choose is " +
  "billed today.";
const CARD_PRIVACY = "Card details go directly to our payment processor and never reach Automark.";
const CHECKOUT_UNAVAILABLE = "Checkout isn't available right now. Try again in a few minutes.";

const RENEWS: Readonly<Record<BillingInterval, string>> = {
  month: "monthly",
  year: "annually",
};

const TRIAL_SUBSCRIPTION = { interval: "month", plan: "team", status: "trialing" } as const;

interface OnboardingPlanCard {
  annualPrice: string;
  label: string;
  members: string;
  price: string;
}

const ONBOARDING_PLAN_CARDS: ReadonlyArray<OnboardingPlanCard> = [
  { annualPrice: "$100/yr", label: "Solo", members: "1", price: "$10/mo" },
  { annualPrice: "$500/yr", label: "Team", members: "5", price: "$50/mo" },
  { annualPrice: "$2,000/yr", label: "Business", members: "25", price: "$200/mo" },
];

function restrictedPlan(overrides: Partial<TeamPlanDto> = {}): TeamPlanDto {
  return {
    plan: null,
    onboardingPlan: null,
    onboardingBillingInterval: null,
    accessState: "restricted",
    status: null,
    billingInterval: null,
    trialEligible: true,
    memberCount: 1,
    limits: null,
    prices: e2e.PLAN_PRICES,
    currentPeriodStart: null,
    currentPeriodEnd: null,
    pendingChange: null,
    canManage: true,
    ...overrides,
  };
}

function signUpOwner(label: string, domain: string = FREE_MAIL_DOMAIN): Promise<Subject> {
  return signUpSubject(subjectTag(), label, { domain, user: e2e.ONBOARDING_TEST_USER });
}

async function signUpVerifiedUser(page: Page): Promise<string> {
  const user = e2e.ONBOARDING_TEST_USER;
  const email = `e2e-onboarding-${uniqueSuffix()}@${FREE_MAIL_DOMAIN}`;

  const signUp = await page.request.post(`${apiBaseUrl}/api/auth/sign-up/email`, {
    data: { email, password: user.password, name: user.name },
    headers: { Origin: webOrigin },
  });
  expect(signUp.ok()).toBeTruthy();

  const signIn = await page.request.post(`${apiBaseUrl}/api/auth/sign-in/email`, {
    data: { email, password: user.password },
    headers: { Origin: webOrigin },
  });
  expect(signIn.ok()).toBeTruthy();

  return email;
}

async function listTeams(apiRequest: APIRequestContext): Promise<ReadonlyArray<TeamDto>> {
  const response = await apiRequest.get(`${apiBaseUrl}/api/teams`);
  expect(response.ok()).toBeTruthy();
  return TeamListResponseSchema.parse(await response.json()).data;
}

async function createRestrictedTeam(
  apiRequest: APIRequestContext,
  name: string,
  slug: string,
): Promise<string> {
  const response = await apiRequest.post("/api/teams", {
    data: { name, slug },
    headers: { [e2e.TEAM_FIXTURE_ACCESS_HEADER]: RESTRICTED_FIXTURE_ACCESS },
  });
  expect(response.status(), `creating ${slug} failed: ${await response.text()}`).toBe(
    httpStatus.CREATED,
  );

  return TeamResponseSchema.parse(await response.json()).data.id;
}

async function pickOnboardingPlanViaApi(
  apiRequest: APIRequestContext,
  teamId: string,
  plan: SelfServeTeamPlanKey,
): Promise<void> {
  const picked = await apiRequest.put(`/api/teams/${teamId}/subscription/onboarding-plan`, {
    data: { plan, interval: "month" },
  });
  expect(picked.ok(), `picking the plan failed: ${await picked.text()}`).toBe(true);
}

async function saveBillingAddressViaApi(
  apiRequest: APIRequestContext,
  teamId: string,
): Promise<void> {
  const saved = await apiRequest.put(`/api/teams/${teamId}/billing/address`, {
    data: {
      name: SAVED_ADDRESS.name,
      country: SAVED_ADDRESS.country,
      line1: SAVED_ADDRESS.line1,
      line2: SAVED_ADDRESS.line2,
      city: SAVED_ADDRESS.city,
      state: SAVED_ADDRESS.state,
      postalCode: SAVED_ADDRESS.postalCode,
    },
  });
  expect(saved.ok(), `saving the address failed: ${await saved.text()}`).toBe(true);
}

async function teamSuggestionViaApi(owner: Subject): Promise<{ name: string; slug: string }> {
  const response = await owner.apiRequest.get("/api/onboarding/team-suggestion");
  expect(response.ok(), `reading the team suggestion failed: ${await response.text()}`).toBe(true);

  return TeamSuggestionResponseSchema.parse(await response.json()).data;
}

async function expectStep(page: Page, teamId: string, step: OnboardingStep): Promise<void> {
  await expect(page, `onboarding should be on the ${step} step`).toHaveURL(
    (url) =>
      url.pathname === routes.onboarding &&
      url.searchParams.get("team") === teamId &&
      url.searchParams.get("step") === step,
  );
}

function stepHeading(page: Page, name: string): Locator {
  return page.getByRole("heading", { name, exact: true });
}

function teamDetailsSubmit(page: Page): Locator {
  return page.getByRole("button", { name: "Continue", exact: true });
}

async function continueFromDetails(page: Page): Promise<void> {
  const submit = teamDetailsSubmit(page);

  await expect(submit, "Continue opens once the slug reads as available").toBeEnabled();
  await submit.click();
}

async function submitTeamDetails(page: Page, name: string, slug: string): Promise<void> {
  const nameInput = page.getByLabel("Team name");

  await expect(nameInput).toHaveValue("");
  await nameInput.fill(name);
  await page.getByLabel("Slug").fill(slug);
  await continueFromDetails(page);
}

function waitForTeamCreation(page: Page): Promise<TeamDto> {
  return page
    .waitForResponse(
      (response) =>
        new URL(response.url()).pathname === "/api/teams" && response.request().method() === "POST",
    )
    .then(async (response) => TeamResponseSchema.parse(await response.json()).data);
}

async function selectCountry(page: Page, name: string): Promise<void> {
  await page.getByLabel("Country").click();
  await page.getByPlaceholder("Search countries…").fill(name);
  await page.getByRole("option", { name, exact: true }).click();
}

async function fillBillingAddress(page: Page): Promise<void> {
  await page.getByLabel("Name or company").fill(SAVED_ADDRESS.name);
  await page.getByLabel("Address line 1").fill(SAVED_ADDRESS.line1);
  await page.getByLabel("City").fill(SAVED_ADDRESS.city);
  await page.getByLabel("Postal code").fill(SAVED_ADDRESS.postalCode);
  await selectCountry(page, "United States");
}

function onboardingPlanCard(page: Page, label: string): Locator {
  return page.locator("div:has(> dl)").filter({ has: page.getByText(label, { exact: true }) });
}

function billingCycleRadio(page: Page, interval: BillingInterval): Locator {
  const group = page.getByRole("radiogroup", { name: "Billing cycle" });

  return interval === "year"
    ? group.getByRole("radio", { name: /^Annual/u })
    : group.getByRole("radio", { name: "Monthly", exact: true });
}

function waitForOnboardingPlanSave(page: Page): Promise<Request> {
  return page.waitForRequest(
    (candidate) =>
      candidate.url().includes("/subscription/onboarding-plan") && candidate.method() === "PUT",
  );
}

function waitForCheckoutStart(page: Page): Promise<Request> {
  return page.waitForRequest(
    (candidate) =>
      candidate.url().includes("/subscription/checkout") && candidate.method() === "POST",
  );
}

async function stubCheckoutStart(page: Page): Promise<void> {
  await page.route("**/api/teams/*/subscription/checkout", (route) =>
    route.fulfill({
      status: httpStatus.OK,
      contentType: "application/json",
      body: JSON.stringify({ success: true, data: { transactionId: "txn_onboarding_e2e" } }),
    }),
  );
}

async function walkPlanToPayment(page: Page, teamId: string): Promise<void> {
  await onboardingPlanCard(page, "Team")
    .getByRole("button", { name: START_TRIAL, exact: true })
    .click();
  await expectStep(page, teamId, "address");
  await expect(stepHeading(page, "Add your billing address")).toBeVisible();

  await fillBillingAddress(page);
  await page.getByRole("button", { name: "Continue to payment" }).click();

  await expectStep(page, teamId, "payment");
  await expect(stepHeading(page, "Add a payment method")).toBeVisible();
}

async function expectTeamTrialCheckout(page: Page, interval: BillingInterval): Promise<void> {
  const checkoutPanel = page.getByRole("region", { name: CHECKOUT_HEADING, exact: true });
  const team = ONBOARDING_PLAN_CARDS[1];

  await expect(
    page.getByRole("heading", { level: 4, name: CHECKOUT_HEADING, exact: true }),
  ).toBeVisible();
  await expect(checkoutPanel.getByRole("term")).toHaveText([
    "Selected plan",
    "Members",
    "Trial",
    "Due today",
    interval === "year" ? "Annual renewal after trial" : "Monthly renewal after trial",
  ]);
  await expect(checkoutPanel.getByRole("definition")).toHaveText([
    "Team",
    `Up to ${planLimits.team.members} members`,
    "7 days",
    "$0.00",
    interval === "year" ? (team?.annualPrice ?? "") : (team?.price ?? ""),
  ]);
  await expect(
    page.getByText(
      "A card is required; nothing is charged today. Unless you cancel before the trial ends, " +
        `the plan renews ${RENEWS[interval]} at the flat team price above, plus tax.`,
    ),
  ).toBeVisible();
  await expect(
    checkoutPanel.locator("iframe").or(checkoutPanel.getByText(CHECKOUT_UNAVAILABLE)),
  ).toBeVisible();
}

async function expectTeamHome(page: Page, team: Readonly<{ name: string; slug: string }>) {
  await expect(page).toHaveURL((url) => url.pathname === routes.teamHome(team.slug));
  await expect(stepHeading(page, `Welcome to ${team.name}`)).toBeVisible();
}

async function openCreateTeamFrom(page: Page, team: ActiveTeam): Promise<void> {
  await page.goto(routes.teamHome(team.slug));
  await teamSwitcherButton(page, team.name).click();

  const createTeam = page.getByRole("link", { name: "Create team", exact: true });
  await expect(createTeam).toHaveAttribute("href", routes.onboardingNewTeam);
  await createTeam.click();

  await expect(page).toHaveURL(/\/onboarding\?new=1$/u);
  await expect(stepHeading(page, "Create your team")).toBeVisible();
}

async function stubCheckoutActivation(
  page: Page,
  teamId: string,
  activated: () => boolean,
): Promise<void> {
  await page.route("**/api/teams", async (route) => {
    if (route.request().method() !== "GET") {
      await route.fallback();
      return;
    }

    const response = await route.fetch();
    const teams = TeamListResponseSchema.parse(await response.json()).data;

    await route.fulfill({
      status: httpStatus.OK,
      contentType: "application/json",
      body: JSON.stringify({
        success: true,
        data: teams.map((team) =>
          team.id === teamId && activated()
            ? { ...team, accessState: "normal", onboardingRequired: false }
            : team,
        ),
      }),
    });
  });
  await page.route(`**/api/teams/${teamId}/billing`, (route) =>
    route.fulfill({
      status: httpStatus.OK,
      contentType: "application/json",
      body: JSON.stringify({ success: true, data: { address: SAVED_ADDRESS } }),
    }),
  );
  await page.route(`**/api/teams/${teamId}/subscription`, (route) =>
    route.fulfill({
      status: httpStatus.OK,
      contentType: "application/json",
      body: JSON.stringify({
        success: true,
        data: activated()
          ? restrictedPlan({
              plan: "solo",
              accessState: "normal",
              status: "trialing",
              limits: planLimits.solo,
              currentPeriodEnd: "2026-09-07T12:00:00.000Z",
            })
          : restrictedPlan({ onboardingPlan: "solo" }),
      }),
    }),
  );
  await seedPlanActivationPending(page, teamId);
}

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

test.describe("Onboarding first team (verified zero-team user)", () => {
  test.describe.configure({ retries: 0 });

  test.beforeEach(async ({ context }) => {
    await context.clearCookies();
  });

  test("creates one restricted first team, resumes at its plan step, and edits it from the back button without a duplicate", async ({
    page,
  }) => {
    const email = await signUpVerifiedUser(page);
    const slug = uniqueSlug(`${SLUG_PREFIX}-first`);
    let created: TeamDto | undefined;

    const team = (): TeamDto => {
      if (created === undefined) {
        throw new Error("the first team was not created");
      }

      return created;
    };

    await test.step("open the app with no team, and land on empty team details", async () => {
      await page.goto(routes.dashboard);
      await expect(page).toHaveURL(new RegExp(`${routes.onboarding}$`, "u"));
      await expect(stepHeading(page, "Create your team")).toBeVisible();

      const account = page.getByRole("button", { name: /Logged in as/u });
      await expect(account).toContainText(email);
      await expect(page.getByRole("link", { name: /^Back to /u })).toHaveCount(0);
      await expect(page.getByRole("navigation", { name: "Sidebar" })).toHaveCount(0);
    });

    await test.step("submit team details, and move on to the plan", async () => {
      const creation = waitForTeamCreation(page);
      await submitTeamDetails(page, "Onboarding First Team", slug);
      created = await creation;

      await expectStep(page, team().id, "plan");
      await expect(stepHeading(page, "Choose a plan")).toBeVisible();

      const teams = await listTeams(page.request);
      expect(teams).toHaveLength(1);
      expect(teams[0]).toMatchObject({ id: team().id, accessState: "restricted" });
    });

    await test.step("go back to team details, find the saved values, and rename the team", async () => {
      await page.getByRole("button", { name: "Back to team details", exact: true }).click();
      await expectStep(page, team().id, "details");
      await expect(page.getByLabel("Team name")).toHaveValue("Onboarding First Team");
      await expect(page.getByLabel("Slug")).toHaveValue(slug);

      await page.getByLabel("Team name").fill("Edited Onboarding Team");
      await continueFromDetails(page);
      await expectStep(page, team().id, "plan");

      const updated = await listTeams(page.request);
      expect(updated, "editing the team should not create another").toHaveLength(1);
      expect(updated[0]).toMatchObject({ id: team().id, name: "Edited Onboarding Team" });
    });

    await test.step("open the app again, and resume at the plan", async () => {
      await page.goto(routes.dashboard);
      await expectStep(page, team().id, "plan");
    });
  });

  test("logs out of the funnel from the top bar, landing on /login", async ({ page }) => {
    await signUpVerifiedUser(page);

    await page.goto(routes.onboarding);
    await expect(stepHeading(page, "Create your team")).toBeVisible();

    await page.getByRole("button", { name: /Logged in as/u }).click();
    await page.getByRole("button", { name: "Log out", exact: true }).click();

    await expect(page).toHaveURL(/\/login$/u);
  });
});

test.describe("Onboarding team details prefill (throwaway owner)", () => {
  const owners: Subject[] = [];
  const contexts: BrowserContext[] = [];

  test.afterEach(async () => {
    await Promise.all(contexts.splice(0).map((context) => context.close()));
    await disposeSubjects(owners.splice(0));
  });

  test("a work email's domain starts the team name and a free slug, and a free-mail address leaves both empty", async ({
    browser,
  }) => {
    await test.step("as a user with a work email, open team details prefilled from the domain", async () => {
      const owner = await signUpOwner("Work", `onb${subjectTag()}.dev`);
      owners.push(owner);
      const suggestion = await teamSuggestionViaApi(owner);
      expect(suggestion.name, "a work domain should suggest a team name").not.toBe("");
      expect(suggestion.slug, "a work domain should suggest a slug").not.toBe("");

      const { context, page } = await openSubjectPage(browser, owner);
      contexts.push(context);
      await page.goto(routes.onboarding);

      await expect(page.getByLabel("Team name")).toHaveValue(suggestion.name);
      await expect(page.getByLabel("Slug")).toHaveValue(suggestion.slug);
      await expect(teamDetailsSubmit(page), "the suggested slug reads as available").toBeEnabled();
    });

    await test.step("as a user with a free-mail address, open empty team details", async () => {
      const owner = await signUpOwner("Free");
      owners.push(owner);
      expect(await teamSuggestionViaApi(owner)).toEqual({ name: "", slug: "" });

      const { context, page } = await openSubjectPage(browser, owner);
      contexts.push(context);
      await page.goto(routes.onboarding);

      await expect(stepHeading(page, "Create your team")).toBeVisible();
      await expect(page.getByLabel("Team name")).toHaveValue("");
      await expect(page.getByLabel("Slug")).toHaveValue("");
    });
  });
});

test.describe("Onboarding further team (throwaway owner)", () => {
  let subject: Subject;
  let working: ActiveTeam;
  let context: BrowserContext;
  let page: Page;

  test.beforeEach(async ({ browser }) => {
    subject = await signUpOwner("Funnel");
    working = await createSubjectTeam(subject, subject.tag, { label: "Working" });
    ({ context, page } = await openSubjectPage(browser, subject));
  });

  test.afterEach(async () => {
    await context.close();
    await disposeSubjects([subject]);
  });

  test("walks a further team from team details to the plan, address and payment, then lands on the team's home", async () => {
    const creation = waitForTeamCreation(page);
    await openCreateTeamFrom(page, working);
    await submitTeamDetails(page, "Further Walk Team", uniqueSlug(`${SLUG_PREFIX}-further`));
    const team = await creation;
    await expectStep(page, team.id, "plan");
    await expect(
      page.getByRole("link", { name: `Back to ${working.name}`, exact: true }),
    ).toHaveAttribute("href", routes.teamHome(working.slug));

    await walkPlanToPayment(page, team.id);

    await seedPlanActivationPending(page, team.id);
    await page.reload();
    await expect(stepHeading(page, "Activating your team")).toBeVisible();
    await seedTeamSubscriptionViaApi(subject.apiRequest, team.id, TRIAL_SUBSCRIPTION);

    await expectTeamHome(page, team);
  });

  test("shows each plan's price and member cap, remembers the annual cycle across reloads, and carries the plan and saved address into an annual checkout", async () => {
    await stubCheckoutStart(page);

    await page.goto(routes.onboardingNewTeam);
    await submitTeamDetails(page, "Annual Cycle Team", uniqueSlug(`${SLUG_PREFIX}-annual`));
    await expect(stepHeading(page, "Choose a plan")).toBeVisible();
    await expect(page.getByText(PLAN_STEP_DESCRIPTION, { exact: true })).toBeVisible();

    const trialButtons = page.getByRole("button", { name: START_TRIAL, exact: true });
    await expect(trialButtons).toHaveCount(ONBOARDING_PLAN_CARDS.length);
    await expect(billingCycleRadio(page, "month")).toBeChecked();

    for (const card of ONBOARDING_PLAN_CARDS) {
      const planCard = onboardingPlanCard(page, card.label);

      await expect(planCard.getByText(card.price, { exact: true })).toBeVisible();
      await expect(
        planCard.getByText(`Free for 7 days, then ${card.price}.`, { exact: true }),
      ).toBeVisible();
      await expect(planCard.getByRole("term")).toHaveText(["Members"]);
      await expect(planCard.getByRole("definition")).toHaveText([card.members]);
    }

    await expect(page.getByRole("link", { name: "Contact", exact: true })).toHaveAttribute(
      "href",
      /^mailto:/u,
    );

    await billingCycleRadio(page, "year").click();
    await expect(billingCycleRadio(page, "year")).toBeChecked();

    for (const card of ONBOARDING_PLAN_CARDS) {
      await expect(
        onboardingPlanCard(page, card.label).getByText(
          `Free for 7 days, then ${card.annualPrice}.`,
          {
            exact: true,
          },
        ),
      ).toBeVisible();
    }

    const planSaved = waitForOnboardingPlanSave(page);
    await onboardingPlanCard(page, "Team")
      .getByRole("button", { name: START_TRIAL, exact: true })
      .click();
    expect((await planSaved).postDataJSON()).toEqual({ plan: "team", interval: "year" });
    await expect(page).toHaveURL(/\/onboarding\?team=.*&step=address$/u);

    await page.reload();
    await expect(stepHeading(page, "Add your billing address")).toBeVisible();
    await expect(page.getByRole("button", { name: "Save address" })).toHaveCount(0);

    await fillBillingAddress(page);
    const checkoutStarted = waitForCheckoutStart(page);
    await page.getByRole("button", { name: "Continue to payment" }).click();

    await expect(page).toHaveURL(/\/onboarding\?team=.*&step=payment$/u);
    await expect(
      page.getByText(`${CARD_PRIVACY} The first charge is when the trial ends.`, { exact: true }),
    ).toBeVisible();
    expect((await checkoutStarted).postDataJSON()).toEqual({ plan: "team", interval: "year" });
    await expectTeamTrialCheckout(page, "year");

    const teamId = new URL(page.url()).searchParams.get("team");
    const billing = await subject.apiRequest.get(`/api/teams/${teamId}/billing`);
    expect(billing.ok(), `reading the billing address failed: ${await billing.text()}`).toBe(true);
    expect(BillingResponseSchema.parse(await billing.json()).data.address).toMatchObject({
      name: SAVED_ADDRESS.name,
      line1: SAVED_ADDRESS.line1,
      city: SAVED_ADDRESS.city,
      postalCode: SAVED_ADDRESS.postalCode,
      country: SAVED_ADDRESS.country,
    });

    await page.getByRole("button", { name: "Back to billing address" }).click();
    await page.getByRole("button", { name: "Back to plan" }).click();
    await expect(page).toHaveURL(/\/onboarding\?team=.*&step=plan$/u);
    await expect(billingCycleRadio(page, "year")).toBeChecked();
  });

  test("chains back from payment to team details and keeps unsaved address edits", async () => {
    await stubCheckoutStart(page);

    await page.goto(routes.onboardingNewTeam);
    const slug = uniqueSlug(`${SLUG_PREFIX}-back`);
    await submitTeamDetails(page, "Back Chain Team", slug);
    await expect(page).toHaveURL(/\/onboarding\?team=.*&step=plan$/u);

    await page.getByRole("button", { name: START_TRIAL, exact: true }).first().click();
    await expect(page).toHaveURL(/\/onboarding\?team=.*&step=address$/u);

    await page.getByLabel("Name or company").fill("Draft Owner");
    await page.getByLabel("Address line 1").fill("1 Draft Street");
    await page.getByRole("button", { name: "Back to plan" }).click();
    await expect(page).toHaveURL(/\/onboarding\?team=.*&step=plan$/u);

    await page.getByRole("button", { name: START_TRIAL, exact: true }).first().click();
    await expect(page.getByLabel("Name or company")).toHaveValue("Draft Owner");
    await expect(page.getByLabel("Address line 1")).toHaveValue("1 Draft Street");

    await page.getByLabel("City").fill(SAVED_ADDRESS.city);
    await page.getByLabel("Postal code").fill(SAVED_ADDRESS.postalCode);
    await selectCountry(page, "United States");
    await page.getByRole("button", { name: "Continue to payment" }).click();
    await expect(page).toHaveURL(/\/onboarding\?team=.*&step=payment$/u);

    await page.getByRole("button", { name: "Back to billing address" }).click();
    await expect(page.getByLabel("Address line 1")).toHaveValue("1 Draft Street");
    await expect(page.getByRole("button", { name: "Continue to payment" })).toBeEnabled();

    await page.getByRole("button", { name: "Back to plan" }).click();
    await page.getByRole("button", { name: "Back to team details" }).click();
    await expect(page).toHaveURL(/\/onboarding\?team=.*&step=details$/u);
    await expect(page.getByLabel("Team name")).toHaveValue("Back Chain Team");
    await expect(page.getByLabel("Slug")).toHaveValue(slug);
  });

  test("keeps Create team in the switcher while another team still needs setup", async () => {
    const pendingSlug = uniqueSlug(`${SLUG_PREFIX}-pending`);
    const pendingName = `Pending Setup Team ${pendingSlug}`;
    await createRestrictedTeam(subject.apiRequest, pendingName, pendingSlug);

    await page.goto(routes.teamHome(working.slug));
    await teamSwitcherButton(page, working.name).click();

    await expect(
      teamSwitcherRow(page, pendingName).getByText("Restricted", { exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Create team", exact: true })).toHaveAttribute(
      "href",
      routes.onboardingNewTeam,
    );
  });

  test("derives the slug from the name until the slug is edited by hand, and a taken or reserved slug blocks Continue until a free one replaces it", async () => {
    const takenSlug = uniqueSlug(`${SLUG_PREFIX}-taken`);
    await createRestrictedTeam(subject.apiRequest, "Taken Slug Team", takenSlug);
    await openCreateTeamFrom(page, working);

    const nameInput = page.getByLabel("Team name");
    const slugInput = page.getByLabel("Slug");
    const submit = teamDetailsSubmit(page);

    await test.step("type a team name, and the slug follows it and reads as free", async () => {
      await nameInput.fill(`${SLUG_PREFIX} Automark ${Date.now()}`);

      await expect(slugInput).toHaveValue(new RegExp(`^${SLUG_PREFIX}-automark-\\d+$`, "u"));
      await expect(submit, "a free slug opens Continue").toBeEnabled();
      await expect(slugInput).not.toHaveAttribute("aria-invalid", "true");
    });

    await test.step("type another team's slug, and Continue closes", async () => {
      await slugInput.fill(takenSlug);

      await expect(slugInput, "a taken slug reads as unavailable").toHaveAttribute(
        "aria-invalid",
        "true",
      );
      await expect(submit, "a taken slug keeps Continue closed").toBeDisabled();
    });

    await test.step("edit the name, and the hand-typed slug stays", async () => {
      await nameInput.fill(`${SLUG_PREFIX} Renamed ${Date.now()}`);

      await expect(slugInput, "a slug typed by hand no longer follows the name").toHaveValue(
        takenSlug,
      );
      await expect(submit).toBeDisabled();
    });

    await test.step("type reserved app routes, and each reads as unavailable", async () => {
      for (const slug of ["settings", "onboarding", "pricing"]) {
        await slugInput.fill(slug);
        await expect(slugInput, `${slug} reads as unavailable`).toHaveAttribute(
          "aria-invalid",
          "true",
        );
        await expect(submit).toBeDisabled();
      }
    });

    await test.step("type a free slug, and Continue opens", async () => {
      await slugInput.fill(uniqueSlug(`${SLUG_PREFIX}-free`));

      await expect(slugInput).not.toHaveAttribute("aria-invalid", "true");
      await expect(submit, "a free slug opens Continue").toBeEnabled();
    });
  });

  test("shows inline errors for a linky or angle-bracket team name and a malformed slug, and submitting an invalid name only validates", async () => {
    await openCreateTeamFrom(page, working);

    const createRequests: string[] = [];
    page.on("request", (candidate) => {
      if (candidate.method() === "POST" && new URL(candidate.url()).pathname === "/api/teams") {
        createRequests.push(candidate.url());
      }
    });

    const nameInput = page.getByLabel("Team name");
    const submit = teamDetailsSubmit(page);

    await nameInput.fill("Automark <script>");
    await expect(page.getByText("Cannot contain < or > characters")).toBeVisible();

    await nameInput.fill("Get rich at evil.com");
    const linkError = page.getByText("Cannot contain links");
    await expect(linkError).toBeVisible();
    await expect(submit).toHaveAttribute("aria-disabled", "true");

    await submit.focus();
    await page.keyboard.press("Enter");
    await expect(linkError).toBeVisible();
    await expect(page).toHaveURL(/\/onboarding\?new=1$/u);
    expect(createRequests).toEqual([]);

    await nameInput.fill(`${SLUG_PREFIX} Clean Team`);
    await expect(linkError).toBeHidden();

    const slugInput = page.getByLabel("Slug");
    await slugInput.fill("Not A Slug!!");
    await expect(slugInput).toHaveAttribute("aria-invalid", "true");
    await expect(submit).toBeDisabled();
  });

  test("offers a way back to the team the funnel was opened from, even when a newer team exists", async () => {
    const listed = (await listTeams(subject.apiRequest)).find((team) => team.id === working.id);

    if (listed === undefined) {
      throw new Error("the owner's working team is missing from the team list");
    }

    await waitPastCreatedSecond(listed.createdAt);
    await createSubjectTeam(subject, subject.tag, { label: "Newer" });

    await openCreateTeamFrom(page, working);
    await expect(page.getByRole("navigation", { name: "Sidebar" })).toHaveCount(0);

    const back = page.getByRole("link", { name: /^Back to /u });
    await expect(back).toHaveAccessibleName(`Back to ${working.name}`);
    await expect(back).toHaveAttribute("href", routes.teamHome(working.slug));

    await back.click();
    await expectTeamHome(page, working);
  });
});

test.describe("Onboarding resume and activation (authenticated)", () => {
  test("resumes a further team at the first billing step that is still incomplete", async ({
    apiRequest,
    page,
  }) => {
    const teamId = await createRestrictedTeam(
      apiRequest,
      "Resume Team",
      uniqueSlug(`${SLUG_PREFIX}-resume`),
    );

    try {
      await stubCheckoutStart(page);

      await test.step("a team with no plan resumes at the plan step", async () => {
        await page.goto(routes.onboardingTeam(teamId));
        await expectStep(page, teamId, "plan");
        await expect(stepHeading(page, "Choose a plan")).toBeVisible();
      });

      await test.step("a step opened too early redirects to the furthest allowed one", async () => {
        await page.goto(routes.onboardingTeam(teamId, "payment"));
        await expectStep(page, teamId, "plan");
      });

      await test.step("with a plan picked, it resumes at the address step", async () => {
        await pickOnboardingPlanViaApi(apiRequest, teamId, "solo");

        await page.goto(routes.onboardingTeam(teamId));
        await expectStep(page, teamId, "address");
        await expect(stepHeading(page, "Add your billing address")).toBeVisible();
      });

      await test.step("with an address saved, it resumes at the payment step", async () => {
        await saveBillingAddressViaApi(apiRequest, teamId);

        await page.goto(routes.onboardingTeam(teamId));
        await expectStep(page, teamId, "payment");
        await expect(stepHeading(page, "Add a payment method")).toBeVisible();
      });
    } finally {
      await apiRequest.delete(`/api/teams/${teamId}`);
    }
  });

  test("offers an owner who used their trial a plan billed today, from the plan step to checkout", async ({
    apiRequest,
    page,
  }) => {
    const teamId = await createRestrictedTeam(
      apiRequest,
      "Used Trial Team",
      uniqueSlug(`${SLUG_PREFIX}-used-trial`),
    );
    let plan = restrictedPlan({ trialEligible: false });

    try {
      await page.route(`**/api/teams/${teamId}/subscription`, (route) =>
        route.fulfill({
          status: httpStatus.OK,
          contentType: "application/json",
          body: JSON.stringify({ success: true, data: plan }),
        }),
      );
      await page.route(`**/api/teams/${teamId}/subscription/onboarding-plan`, (route) => {
        plan = restrictedPlan({
          trialEligible: false,
          onboardingPlan: "team",
          onboardingBillingInterval: "month",
        });

        return route.fulfill({
          status: httpStatus.OK,
          contentType: "application/json",
          body: JSON.stringify({ success: true, data: plan }),
        });
      });
      await page.route(`**/api/teams/${teamId}/billing`, (route) =>
        route.fulfill({
          status: httpStatus.OK,
          contentType: "application/json",
          body: JSON.stringify({ success: true, data: { address: SAVED_ADDRESS } }),
        }),
      );
      await stubCheckoutStart(page);

      await page.goto(routes.onboardingTeam(teamId));
      await expectStep(page, teamId, "plan");
      await expect(page.getByText(USED_TRIAL_PLAN_STEP_DESCRIPTION, { exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: START_TRIAL, exact: true })).toHaveCount(0);
      await expect(page.getByRole("button", { name: SUBSCRIBE, exact: true })).toHaveCount(
        ONBOARDING_PLAN_CARDS.length,
      );

      for (const card of ONBOARDING_PLAN_CARDS) {
        await expect(
          onboardingPlanCard(page, card.label).getByText(`${card.price}, billed today.`, {
            exact: true,
          }),
        ).toBeVisible();
      }

      const planSaved = waitForOnboardingPlanSave(page);
      await onboardingPlanCard(page, "Team")
        .getByRole("button", { name: SUBSCRIBE, exact: true })
        .click();
      expect((await planSaved).postDataJSON()).toEqual({ plan: "team", interval: "month" });
      await expectStep(page, teamId, "address");

      await page.goto(routes.onboardingTeam(teamId));
      await expectStep(page, teamId, "payment");
      await expect(
        page.getByText(`${CARD_PRIVACY} The plan is charged when checkout completes.`, {
          exact: true,
        }),
      ).toBeVisible();

      const checkoutPanel = page.getByRole("region", { name: "Subscribe to Team", exact: true });
      await expect(checkoutPanel.getByRole("term")).toHaveText([
        "Selected plan",
        "Members",
        "Billed today",
      ]);
      await expect(checkoutPanel.getByRole("definition")).toHaveText([
        "Team",
        `Up to ${planLimits.team.members} members`,
        ONBOARDING_PLAN_CARDS[1]?.price ?? "",
      ]);
      await expect(page.getByText(/nothing is charged today/u)).toHaveCount(0);
    } finally {
      await apiRequest.delete(`/api/teams/${teamId}`);
    }
  });

  test("holds the payment step on a loader until the server reports the team activated", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug(`${SLUG_PREFIX}-activation`);
    const name = "Activation Pending Team";
    const teamId = await createRestrictedTeam(apiRequest, name, slug);
    let activated = false;
    const visited = recordMainFrameUrls(page);

    try {
      await stubCheckoutActivation(page, teamId, () => activated);

      await page.goto(routes.onboardingTeam(teamId));
      await expectStep(page, teamId, "payment");
      await expect(stepHeading(page, "Activating your team")).toBeVisible();
      await expect(page.getByText("Confirming your subscription…", { exact: true })).toBeVisible();
      await expect(stepHeading(page, CHECKOUT_HEADING)).toHaveCount(0);

      activated = true;

      await expect(page).toHaveURL(new RegExp(`/${slug}$`, "u"), {
        timeout: time.FIFTEEN_SECONDS,
      });
      await expect(stepHeading(page, `Welcome to ${name}`)).toBeVisible();
      expect(visited.filter((url) => url.includes("step=plan"))).toEqual([]);
    } finally {
      await apiRequest.delete(`/api/teams/${teamId}`);
    }
  });
});

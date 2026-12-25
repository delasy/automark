import { billing, httpStatus, routes } from "@huglead/shared/constants";
import { BillingResponseSchema, type OrganizationResponse } from "@huglead/shared/dtos";
import type { APIRequestContext, Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { lapseOrganizationViaApi } from "./support/organization-subscription";
import { uniqueSlug } from "./support/unique";

const ADDRESS_REQUIRED_NOTICE = "Add your billing address below to subscribe again.";
const LONG_COUNTRY_NAME = "South Georgia & South Sandwich Islands";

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

async function deleteOrganizationIfPresent(
  apiRequest: APIRequestContext,
  organizationId: string,
): Promise<void> {
  await apiRequest.delete(`/api/organizations/${organizationId}`);
}

async function selectCountry(page: Page, name: string): Promise<void> {
  await page.getByLabel("Country").click();
  await page.getByPlaceholder("Search countries…").fill(name);
  await page.getByRole("option", { name, exact: true }).click();
}

function subscriptionSection(page: Page): Locator {
  return page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Subscription", exact: true, level: 5 }) })
    .filter({ hasNot: page.locator("section") });
}

function addressSection(page: Page): Locator {
  return page
    .locator("section")
    .filter({
      has: page.getByRole("heading", { name: "Billing address", exact: true, level: 5 }),
    })
    .filter({ hasNot: page.locator("section") });
}

function editButton(section: Locator): Locator {
  return section.getByRole("button", { name: "Edit", exact: true });
}

function cancelButton(section: Locator): Locator {
  return section.getByRole("button", { name: "Cancel", exact: true });
}

interface AddressCardExpectation {
  city: string;
  country: string;
  line1: string;
  name: string;
  postalCode: string;
}

const SPRINGFIELD_ADDRESS: AddressCardExpectation = {
  city: "Springfield",
  country: "United States",
  line1: "742 Evergreen Terrace",
  name: "Springfield Co",
  postalCode: "49007",
};

const SPRINGFIELD_ADDRESS_BODY = {
  city: SPRINGFIELD_ADDRESS.city,
  country: "US",
  line1: SPRINGFIELD_ADDRESS.line1,
  name: SPRINGFIELD_ADDRESS.name,
  postalCode: SPRINGFIELD_ADDRESS.postalCode,
};

async function expectAddressCard(section: Locator, address: AddressCardExpectation): Promise<void> {
  await expect(editButton(section), "a saved address should offer Edit").toBeVisible();
  await expect(
    section.getByRole("textbox"),
    "a saved address should read as text, not form fields",
  ).toHaveCount(0);
  await expect(section.getByRole("button", { name: "Save address", exact: true })).toHaveCount(0);

  for (const value of Object.values(address)) {
    await expect(section, `the card should show ${value}`).toContainText(value);
  }
}

async function fillRequiredAddress(page: Page, name: string): Promise<void> {
  await page.getByLabel("Address line 1").fill("1 Infinite Loop");
  await page.getByLabel("Name or company").fill(name);
  await page.getByLabel("City").fill("Cupertino");
  await page.getByLabel("Postal code").fill("95014");
  await selectCountry(page, "United States");
}

test.describe("Organization billing page (authenticated, owner)", () => {
  test("shows an error with Try again instead of the address form when billing fails to load, and recovers", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tb-error");
    const organizationId = await createOrganization(apiRequest, "Billing Error Organization", slug);

    try {
      await test.step("the billing read fails", async () => {
        await page.route(`**/api/organizations/${organizationId}/billing`, (route) =>
          route.fulfill({
            status: httpStatus.INTERNAL_SERVER_ERROR,
            contentType: "application/json",
            body: JSON.stringify({ success: false, error: { code: "INTERNAL", message: "boom" } }),
          }),
        );
      });

      await test.step("the owner opens the billing page", async () => {
        await page.goto(routes.organizationBilling(slug));
      });

      await expect(
        addressSection(page).getByText("We couldn't load your billing address.", { exact: true }),
        "a failed billing read should show the error state",
      ).toBeVisible();
      await expect(
        page.getByLabel("Address line 1"),
        "the address form should not render over a failed read",
      ).toHaveCount(0);

      await test.step("the owner tries again once billing can be read", async () => {
        await page.unroute(`**/api/organizations/${organizationId}/billing`);
        await addressSection(page).getByRole("button", { name: "Try again", exact: true }).click();
        await expect(page.getByLabel("Address line 1")).toHaveValue("");
      });
    } finally {
      await deleteOrganizationIfPresent(apiRequest, organizationId);
    }
  });

  test("an organization's first billing address saves into a read-only card that outlives a reload and opens the way to subscribe", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tb-save");
    const organizationId = await createOrganization(apiRequest, "Billing Save Organization", slug);
    const section = addressSection(page);
    const saveButton = page.getByRole("button", { name: "Save address", exact: true });
    const subscribe = subscriptionSection(page).getByRole("button", {
      name: "Subscribe",
      exact: true,
    });
    const countryTrigger = page.getByLabel("Country");

    try {
      await lapseOrganizationViaApi(apiRequest, organizationId);

      await test.step("the owner opens billing for a canceled organization with no address", async () => {
        await page.goto(routes.organizationBilling(slug));
        await expect(
          subscriptionSection(page).getByText(ADDRESS_REQUIRED_NOTICE, { exact: true }),
          "the subscription section should ask for an address first",
        ).toBeVisible();
        await expect(subscribe, "subscribing should wait for an address").toBeDisabled();
        await expect(
          page.getByLabel("Address line 1"),
          "an organization with no address should get the form directly",
        ).toHaveValue("");
        await expect(
          page.getByLabel("City"),
          "the rest of the form should wait for address line 1",
        ).toHaveCount(0);
        await expect(editButton(section), "there is no saved address to edit yet").toHaveCount(0);
        await expect(cancelButton(section), "there is no saved address to return to").toHaveCount(
          0,
        );
      });

      await test.step("the owner fills the address form", async () => {
        await page.getByLabel("Address line 1").fill("742 Evergreen Terrace");
        await expect(saveButton, "an incomplete address should not be savable").toBeDisabled();
        await page.getByLabel("Name or company").fill("Springfield Co");
        await page.getByLabel("City").fill("Springfield");
        await page.getByLabel("Postal code").fill("49007");
        await expect(saveButton, "the address still lacks a country").toBeDisabled();
        await expect(
          countryTrigger,
          "an untouched country should not be flagged yet",
        ).not.toHaveAttribute("aria-invalid", "true");
        await expect(cancelButton(section), "a first address has no card to return to").toHaveCount(
          0,
        );
      });

      await test.step("the owner submits the address with no country", async () => {
        await page.getByLabel("Postal code").press("Enter");
        await expect(countryTrigger, "a blank country should be marked invalid").toHaveAttribute(
          "aria-invalid",
          "true",
        );
        await expect(
          countryTrigger,
          "the country field should be described by its error",
        ).toHaveAccessibleDescription(/\S/u);

        const res = await apiRequest.get(`/api/organizations/${organizationId}/billing`);
        expect(
          BillingResponseSchema.parse(await res.json()).data.address,
          "an address with no country should not be saved",
        ).toBeNull();
      });

      await test.step("the owner picks a country", async () => {
        await selectCountry(page, "United States");
        await expect(countryTrigger, "a picked country should clear the error").not.toHaveAttribute(
          "aria-invalid",
          "true",
        );
        await expect(countryTrigger).toHaveAccessibleDescription("");
        await expect(saveButton, "a complete address should be savable").toBeEnabled();
      });

      await test.step("the owner saves the address", async () => {
        await saveButton.click();
        await expect(page.getByText("Billing address saved", { exact: true })).toBeVisible();
        await expectAddressCard(section, SPRINGFIELD_ADDRESS);
      });

      await test.step("the owner reloads the page", async () => {
        await page.reload();
        await expectAddressCard(section, SPRINGFIELD_ADDRESS);
      });

      const res = await apiRequest.get(`/api/organizations/${organizationId}/billing`);
      expect(
        BillingResponseSchema.parse(await res.json()).data.address,
        "the api should return the address the owner saved",
      ).toMatchObject({
        city: "Springfield",
        country: "US",
        line1: "742 Evergreen Terrace",
        name: "Springfield Co",
        postalCode: "49007",
      });

      await expect(
        subscriptionSection(page).getByText(ADDRESS_REQUIRED_NOTICE, { exact: true }),
        "the address notice should go once an address is saved",
      ).toBeHidden();
      await expect(subscribe, "a saved address should open the way to subscribe").toBeEnabled();
    } finally {
      await deleteOrganizationIfPresent(apiRequest, organizationId);
    }
  });

  test("edits a saved address through Edit: Save shows the card with the new city, Cancel returns to it unchanged", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tb-edit");
    const organizationId = await createOrganization(apiRequest, "Billing Edit Organization", slug);
    const section = addressSection(page);
    const saveButton = section.getByRole("button", { name: "Save address", exact: true });
    const oaklandAddress = { ...SPRINGFIELD_ADDRESS, city: "Oakland" };

    try {
      const saved = await apiRequest.put(`/api/organizations/${organizationId}/billing/address`, {
        data: SPRINGFIELD_ADDRESS_BODY,
      });
      expect(saved.ok(), `saving the billing address failed: ${await saved.text()}`).toBe(true);

      await test.step("the owner opens billing for an organization with a saved address", async () => {
        await page.goto(routes.organizationBilling(slug));
        await expectAddressCard(section, SPRINGFIELD_ADDRESS);
      });

      await test.step("the owner clicks Edit", async () => {
        await editButton(section).click();
        await expect(page.getByLabel("Address line 1")).toHaveValue("742 Evergreen Terrace");
        await expect(page.getByLabel("Name or company")).toHaveValue("Springfield Co");
        await expect(page.getByLabel("City")).toHaveValue("Springfield");
        await expect(page.getByLabel("Postal code")).toHaveValue("49007");
        await expect(page.getByLabel("Country")).toContainText("United States");
        await expect(saveButton, "an unchanged saved address should not be savable").toBeDisabled();
        await expect(cancelButton(section)).toBeEnabled();
        await expect(editButton(section), "the form replaces the card").toHaveCount(0);
      });

      await test.step("the owner changes the city and saves", async () => {
        await page.getByLabel("City").fill("Oakland");
        await expect(saveButton, "a changed address should be savable").toBeEnabled();
        await saveButton.click();
        await expect(page.getByText("Billing address saved", { exact: true })).toBeVisible();
        await expectAddressCard(section, oaklandAddress);
        await expect(section, "the card should drop the old city").not.toContainText(
          "Springfield,",
        );
      });

      const res = await apiRequest.get(`/api/organizations/${organizationId}/billing`);
      expect(
        BillingResponseSchema.parse(await res.json()).data.address,
        "the api should return the edited city",
      ).toMatchObject({ city: "Oakland", line1: "742 Evergreen Terrace" });

      await test.step("the owner edits the city again and cancels", async () => {
        await editButton(section).click();
        await expect(page.getByLabel("City")).toHaveValue("Oakland");
        await page.getByLabel("City").fill("Berkeley");
        await cancelButton(section).click();
        await expectAddressCard(section, oaklandAddress);
        await expect(section, "a canceled edit should not reach the card").not.toContainText(
          "Berkeley",
        );
      });

      await test.step("the owner clicks Edit once more", async () => {
        await editButton(section).click();
        await expect(page.getByLabel("City"), "cancel should discard the edit").toHaveValue(
          "Oakland",
        );
      });
    } finally {
      await deleteOrganizationIfPresent(apiRequest, organizationId);
    }
  });

  test("rejects a linky or angle-bracket billing name with an inline error", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tb-sanitize");
    const organizationId = await createOrganization(
      apiRequest,
      "Billing Sanitize Organization",
      slug,
    );
    const nameInput = page.getByLabel("Name or company");
    const saveButton = page.getByRole("button", { name: "Save address", exact: true });

    try {
      await test.step("the owner fills an address with a link in the name", async () => {
        await page.goto(routes.organizationBilling(slug));
        await expect(page.getByLabel("Address line 1")).toHaveValue("");
        await fillRequiredAddress(page, "Buy credits at evil.com");
        await expect(page.getByText("Cannot contain links", { exact: true })).toBeVisible();
        await expect(saveButton, "a linky name should block saving").toBeDisabled();
      });

      await test.step("the owner puts angle brackets in the name", async () => {
        await nameInput.fill("Huglead <Inc>");
        await expect(
          page.getByText("Cannot contain < or > characters", { exact: true }),
        ).toBeVisible();
        await expect(saveButton, "angle brackets should block saving").toBeDisabled();
      });

      await test.step("the owner fixes the name", async () => {
        await nameInput.fill("Huglead Inc");
        await expect(page.getByText("Cannot contain links", { exact: true })).toBeHidden();
        await expect(
          page.getByText("Cannot contain < or > characters", { exact: true }),
        ).toBeHidden();
        await expect(saveButton, "a clean name should allow saving").toBeEnabled();
      });
    } finally {
      await deleteOrganizationIfPresent(apiRequest, organizationId);
    }
  });

  test("names each missing or over-long address field inline and shows a long country", async ({
    apiRequest,
    page,
  }) => {
    const slug = uniqueSlug("tb-validate");
    const organizationId = await createOrganization(
      apiRequest,
      "Billing Validation Organization",
      slug,
    );
    const saveButton = page.getByRole("button", { name: "Save address", exact: true });
    const countryTrigger = page.getByLabel("Country");

    try {
      await test.step("the owner fills an address in a long-named country", async () => {
        await page.goto(routes.organizationBilling(slug));
        await expect(page.getByLabel("Address line 1")).toHaveValue("");
        await page.getByLabel("Address line 1").fill("King Edward Point");
        await page.getByLabel("Name or company").fill("Grytviken Research");
        await page.getByLabel("City").fill("Grytviken");
        await page.getByLabel("Postal code").fill("SIQQ 1ZZ");
        await selectCountry(page, LONG_COUNTRY_NAME);

        const selectedName = countryTrigger.getByText(LONG_COUNTRY_NAME, { exact: true });
        await expect(selectedName, "the trigger should show the whole country name").toBeVisible();
        await expect(
          countryTrigger,
          "the trigger should not lean on a native tooltip",
        ).not.toHaveAttribute("title");
        await expect(countryTrigger.locator("[title]")).toHaveCount(0);
        await expect(saveButton, "a complete address should be savable").toBeEnabled();
      });

      await test.step("the owner clears the city, postal code and name", async () => {
        await page.getByLabel("City").fill("");
        await expect(page.getByText("City is required", { exact: true })).toBeVisible();
        await page.getByLabel("Postal code").fill("");
        await expect(page.getByText("Postal code is required", { exact: true })).toBeVisible();
        await page.getByLabel("Name or company").fill("");
        await expect(page.getByText("Name is required", { exact: true })).toBeVisible();
        await expect(saveButton, "missing fields should block saving").toBeDisabled();
      });

      await test.step("the owner types a name past the length limit", async () => {
        await page
          .getByLabel("Name or company")
          .fill("A".repeat(billing.address.NAME_MAX_LENGTH + 1));
        await expect(page.getByText("Too long", { exact: true })).toBeVisible();
        await expect(page.getByText("Name is required", { exact: true })).toBeHidden();
        await expect(saveButton).toBeDisabled();
      });

      await test.step("the owner clears address line 1", async () => {
        await page.getByLabel("Address line 1").fill("");
        await expect(page.getByText("Address is required", { exact: true })).toBeVisible();
        await expect(
          page.getByLabel("City"),
          "an unsaved address with an empty line 1 should fold the rest of the form",
        ).toHaveCount(0);
      });
    } finally {
      await deleteOrganizationIfPresent(apiRequest, organizationId);
    }
  });
});

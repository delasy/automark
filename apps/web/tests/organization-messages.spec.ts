import { httpStatus, routes } from "@huglead/shared/constants";
import { OrganizationResponseSchema } from "@huglead/shared/dtos";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { seedLeadsViaApi } from "./support/leads-page";
import { expectHydrated } from "./support/react-hydration";
import { openTab, tabPanel } from "./support/tabs";
import { uniqueSlug } from "./support/unique";

const READY_LEAD = "Robin Vale";
const WRITTEN_BY_HUGLEAD = "Hi Robin, saw you asked how to stop missing invoices. Worth a look?";
const TEMPLATE = "Seeded product does this. How do you handle it today?";

async function openMessageSettings(page: Page, slug: string): Promise<void> {
  await page.goto(routes.organizationMessages(slug));
  await expectHydrated(
    page.getByRole("radio", { name: "AI-powered icebreaker" }),
    "the message choice",
  );
}

async function openLead(page: Page, slug: string): Promise<void> {
  await page.goto(routes.organizationHome(slug));
  const lead = page.getByRole("link", { exact: true, name: READY_LEAD });
  await expectHydrated(lead, "the lead");
  await lead.click();
}

test("the owner writes a template, sees what a lead gets, and finds exactly that on the lead", async ({
  apiRequest,
  page,
}) => {
  const slug = uniqueSlug("messages");
  const created = await apiRequest.post("/api/organizations", {
    data: { name: "Messages Organization", slug },
  });
  expect(created.status(), "the organization should be created").toBe(httpStatus.CREATED);
  const { id } = OrganizationResponseSchema.parse(await created.json()).data;

  const template = page.getByRole("textbox", { name: "Your template" });
  const save = page.getByRole("button", { exact: true, name: "Save" });
  const saved = page.getByText("Saved", { exact: true });
  const main = page.getByRole("main");
  const panel = page.getByRole("dialog", { exact: true, name: READY_LEAD });
  const reply = `${TEMPLATE}\n\nDisclosure: Seeded product is my product.`;

  try {
    await seedLeadsViaApi(apiRequest, id);

    await test.step("inserts a variable that Huglead doesn't know for the lead", async () => {
      await openMessageSettings(page, slug);
      await page.getByRole("radio", { name: "My own template" }).click();
      await template.fill("How is ");
      await page.getByRole("button", { name: "Insert variable" }).click();
      await page.getByRole("button", { name: "Company" }).click();

      await expect(template).toHaveValue("How is {company}");
      await expect(template).toBeFocused();
      await expect(main.getByText("0 of 1 unsent lead", { exact: false })).toBeVisible();
      await expect(main.getByText("lead's company", { exact: false })).toBeVisible();
    });

    await test.step("writes one that every lead can get, and saves it", async () => {
      await template.fill(TEMPLATE);
      await expect(main.getByText("1 of 1 unsent lead", { exact: false })).toBeVisible();
      await expect(
        tabPanel(page, "Direct message").getByText(TEMPLATE, { exact: true }),
      ).toBeVisible();
      await openTab(page, "Public reply");
      await expect(tabPanel(page, "Public reply").getByText(reply, { exact: true })).toBeVisible();

      await save.click();
      await expect(saved).toBeVisible();
      await expect(save, "the saved template should leave nothing to save").toBeDisabled();
    });

    await test.step("finds the previewed messages on the lead", async () => {
      await openLead(page, slug);
      await expect(panel.getByText(TEMPLATE, { exact: true })).toBeVisible();
      await openTab(page, "Public reply");
      await expect(panel.getByText(reply, { exact: true })).toBeVisible();
    });

    await test.step("goes back to Huglead's messages, which are still there", async () => {
      await openMessageSettings(page, slug);
      await expect(template).toHaveValue(TEMPLATE);
      await page.getByRole("radio", { name: "AI-powered icebreaker" }).click();
      await save.click();
      await expect(saved).toBeVisible();

      await openLead(page, slug);
      await expect(panel.getByText(WRITTEN_BY_HUGLEAD, { exact: true })).toBeVisible();
    });
  } finally {
    await apiRequest.delete(`/api/organizations/${id}`);
  }
});

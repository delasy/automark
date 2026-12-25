import { httpStatus, routes } from "@huglead/shared/constants";
import { OrganizationResponseSchema } from "@huglead/shared/dtos";
import { expect, test } from "./fixtures";
import { expectLeadsPage, seedLeadsViaApi } from "./support/leads-page";
import { expectHydrated } from "./support/react-hydration";
import { uniqueSlug } from "./support/unique";

const READY_LEAD = "Robin Vale";
const REPLIED_LEAD = "Sam Hollis";
const READY_MESSAGE = "Hi Robin, saw you asked how to stop missing invoices. Worth a look?";

test("rejects a lead, takes it back, copies its message and marks it as sent", async ({
  apiRequest,
  context,
  page,
}) => {
  const slug = uniqueSlug("leads");
  const created = await apiRequest.post("/api/organizations", {
    data: { name: "Leads Organization", slug },
  });
  expect(created.status(), "the organization should be created").toBe(httpStatus.CREATED);
  const { id } = OrganizationResponseSchema.parse(await created.json()).data;

  const readyLead = page.getByRole("link", { exact: true, name: READY_LEAD });
  const repliedLead = page.getByRole("link", { exact: true, name: REPLIED_LEAD });
  const panel = page.getByRole("dialog", { exact: true, name: READY_LEAD });

  try {
    await seedLeadsViaApi(apiRequest, id);
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);

    await test.step("opens Leads and keeps only the ready ones", async () => {
      await page.goto(routes.organizationHome(slug));
      await expectLeadsPage(page);
      await expect(repliedLead).toBeVisible();

      const ready = page.getByRole("tab", { name: "Ready" });
      await expectHydrated(ready, "the Ready filter");
      await ready.click();

      await expect(repliedLead).toHaveCount(0);
      await expect(readyLead).toBeVisible();
    });

    await test.step("rejects the lead in one click and says why", async () => {
      const row = page.getByRole("listitem").filter({ has: readyLead });
      const reason = row.getByRole("button", { name: "Not the right role" });
      await row.getByRole("button", { name: "Reject" }).click();
      await reason.click();

      await expect(reason).toHaveAttribute("aria-pressed", "true");
      await expect(row.getByText("Rejected", { exact: true })).toBeVisible();
    });

    await test.step("finds it under Rejected and takes it back", async () => {
      await page.getByRole("tab", { name: "Rejected" }).click();
      const row = page.getByRole("listitem").filter({ has: readyLead });
      await expect(row.getByRole("button", { name: "Not the right role" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      await row.getByRole("button", { name: "Undo" }).click();
      await expect(readyLead).toHaveCount(0);

      await page.getByRole("tab", { name: "Ready" }).click();
      await expect(readyLead).toBeVisible();
    });

    await test.step("opens the lead and copies the message", async () => {
      await readyLead.click();
      await expect(panel).toBeVisible();
      await expect(panel.getByRole("link", { name: "Open profile" })).toBeVisible();
      await panel.getByRole("button", { exact: true, name: "Copy" }).click();

      await expect(panel.getByRole("button", { name: "Copied" })).toBeVisible();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(READY_MESSAGE);
    });

    await test.step("marks it as sent", async () => {
      const markAsSent = panel.getByRole("button", { exact: true, name: "Mark as sent" });
      await markAsSent.click();
      await panel.getByRole("button", { name: "Undo" }).click();
      await markAsSent.click();

      await expect(panel.getByText("Contacted", { exact: true })).toBeVisible();
      await expect(panel.getByText("Sent", { exact: true })).toBeVisible();
    });

    await test.step("goes back to a list without it", async () => {
      await page.goBack();

      await expect(panel).toHaveCount(0);
      await expect(page.getByRole("tab", { name: "Contacted" })).toBeVisible();
      await expect(readyLead).toHaveCount(0);
    });
  } finally {
    await apiRequest.delete(`/api/organizations/${id}`);
  }
});

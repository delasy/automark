import { errors, httpStatus } from "@huglead/shared/constants";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockRepositories } = vi.hoisted(() => ({
  mockRepositories: {
    organization: {
      findById: vi.fn<(id: string, tx?: unknown) => Promise<unknown>>(),
    },
    billingAddress: {
      findByOrganization: vi.fn<(organizationId: string, tx?: unknown) => Promise<unknown>>(),
      upsert: vi.fn<(organizationId: string, data: unknown, tx?: unknown) => Promise<unknown>>(),
    },
  },
}));

vi.mock("@huglead/db", () => ({
  repositories: mockRepositories,
}));

const { OrganizationBillingService } =
  await import("../../../src/services/organization-billing.service.js");

const addressInput = {
  name: "Huglead Inc",
  country: "US",
  line1: "1 Market St",
  line2: null,
  city: "San Francisco",
  state: "CA",
  postalCode: "94105",
};

function makeService() {
  return new OrganizationBillingService();
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("OrganizationBillingService.getBilling", () => {
  it("throws 404 NOT_FOUND when the organization does not exist", async () => {
    mockRepositories.organization.findById.mockResolvedValueOnce(null);
    mockRepositories.billingAddress.findByOrganization.mockResolvedValueOnce(null);

    await expect(makeService().getBilling("t_missing")).rejects.toMatchObject({
      status: httpStatus.NOT_FOUND,
      message: errors.NOT_FOUND,
    });
  });
});

describe("OrganizationBillingService.upsertAddress", () => {
  it("throws 404 NOT_FOUND when the organization does not exist", async () => {
    mockRepositories.organization.findById.mockResolvedValueOnce(null);

    await expect(makeService().upsertAddress("t_1", addressInput)).rejects.toMatchObject({
      status: httpStatus.NOT_FOUND,
      message: errors.NOT_FOUND,
    });
    expect(mockRepositories.billingAddress.upsert).not.toHaveBeenCalled();
  });
});

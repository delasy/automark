import { errors, httpStatus } from "@automark/shared/constants";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockRepositories } = vi.hoisted(() => ({
  mockRepositories: {
    team: {
      findById: vi.fn<(id: string, tx?: unknown) => Promise<unknown>>(),
    },
    billingAddress: {
      findByTeam: vi.fn<(teamId: string, tx?: unknown) => Promise<unknown>>(),
      upsert: vi.fn<(teamId: string, data: unknown, tx?: unknown) => Promise<unknown>>(),
    },
  },
}));

vi.mock("@automark/db", () => ({
  repositories: mockRepositories,
}));

const { TeamBillingService } = await import("../../../src/services/team-billing.service.js");

const addressInput = {
  name: "Automark Inc",
  country: "US",
  line1: "1 Market St",
  line2: null,
  city: "San Francisco",
  state: "CA",
  postalCode: "94105",
};

function makeService() {
  return new TeamBillingService();
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("TeamBillingService.getBilling", () => {
  it("throws 404 NOT_FOUND when the team does not exist", async () => {
    mockRepositories.team.findById.mockResolvedValueOnce(null);
    mockRepositories.billingAddress.findByTeam.mockResolvedValueOnce(null);

    await expect(makeService().getBilling("t_missing")).rejects.toMatchObject({
      status: httpStatus.NOT_FOUND,
      message: errors.NOT_FOUND,
    });
  });
});

describe("TeamBillingService.upsertAddress", () => {
  it("throws 404 NOT_FOUND when the team does not exist", async () => {
    mockRepositories.team.findById.mockResolvedValueOnce(null);

    await expect(makeService().upsertAddress("t_1", addressInput)).rejects.toMatchObject({
      status: httpStatus.NOT_FOUND,
      message: errors.NOT_FOUND,
    });
    expect(mockRepositories.billingAddress.upsert).not.toHaveBeenCalled();
  });
});

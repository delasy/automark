import type { BillingAddress, Organization, PaddleAddress, User } from "@huglead/db";
import { errors, httpStatus } from "@huglead/shared/constants";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockDeep } from "vitest-mock-extended";
import type { PaddleProvider } from "../../../src/lib/payments/paddle-provider.js";

const { mockRepositories, mockReportError } = vi.hoisted(() => ({
  mockReportError: vi.fn(),
  mockRepositories: {
    organization: {
      findById: vi.fn<(id: string) => Promise<Organization | null>>(),
    },
    billingAddress: {
      findByOrganization: vi.fn<(organizationId: string) => Promise<BillingAddress | null>>(),
    },
    user: {
      findById: vi.fn<(id: string) => Promise<User | null>>(),
      setPaddleCustomerId: vi.fn<(id: string, customerId: string) => Promise<User>>(),
    },
    paddleAddress: {
      findByUserAndOrganization:
        vi.fn<(userId: string, organizationId: string) => Promise<PaddleAddress | null>>(),
      set: vi.fn<
        (userId: string, organizationId: string, addressId: string) => Promise<PaddleAddress>
      >(),
    },
  },
}));

vi.mock("../../../src/lib/error-reporting.js", () => ({ reportError: mockReportError }));
vi.mock("@huglead/db", () => ({ repositories: mockRepositories }));
vi.mock("../../../src/lib/payments/paddle-provider.js", () => ({
  PaddleProviderError: class PaddleProviderError extends Error {
    public constructor(
      public readonly kind: string,
      message: string,
    ) {
      super(message);
      this.name = "PaddleProviderError";
    }
  },
}));

const { PaddleAccountService } = await import("../../../src/services/paddle-account.service.js");
const { PaddleProviderError } = await import("../../../src/lib/payments/paddle-provider.js");

const baseUser: User = {
  id: "u_1",
  name: "Buyer",
  email: "buyer@example.com",
  emailVerified: true,
  image: null,
  lastOrganizationId: null,
  paddleCustomerId: "ctm_1",
  createdAt: new Date("2026-04-01T00:00:00.000Z"),
  updatedAt: new Date("2026-04-01T00:00:00.000Z"),
};

function makeProvider() {
  const paddle = mockDeep<PaddleProvider>();
  paddle.isConfigured.mockReturnValue(true);
  return paddle;
}

beforeEach(() => {
  vi.clearAllMocks();
});

const buyer = { id: "u_1", email: "buyer@example.com", name: "Buyer" };

const baseAddress: BillingAddress = {
  id: "ba_1",
  organizationId: "t_1",
  name: "Huglead Inc",
  country: "US",
  line1: "1 Market St",
  line2: null,
  city: "San Francisco",
  state: "CA",
  postalCode: "94105",
  createdAt: new Date("2026-05-26T00:00:00.000Z"),
  updatedAt: new Date("2026-05-26T00:00:00.000Z"),
};

const baseMapping: PaddleAddress = {
  id: "pa_1",
  userId: "u_1",
  organizationId: "t_1",
  paddleAddressId: "add_1",
  createdAt: new Date("2026-05-26T00:00:00.000Z"),
  updatedAt: new Date("2026-05-26T00:00:00.000Z"),
};

describe("PaddleAccountService.ensureCustomerAndAddress", () => {
  it("reuses the buyer's customer and mapped address, and refreshes the address", async () => {
    const paddle = makeProvider();
    mockRepositories.user.findById.mockResolvedValueOnce(baseUser);
    mockRepositories.paddleAddress.findByUserAndOrganization.mockResolvedValueOnce(baseMapping);
    paddle.getCustomer.mockResolvedValueOnce({ id: "ctm_1", email: "buyer@example.com" });

    const result = await new PaddleAccountService(paddle).ensureCustomerAndAddress(
      buyer,
      "t_1",
      baseAddress,
    );

    expect(result).toEqual({ customerId: "ctm_1", addressId: "add_1" });
    expect(paddle.createCustomer).not.toHaveBeenCalled();
    expect(paddle.updateCustomer).not.toHaveBeenCalled();
    expect(paddle.createAddress).not.toHaveBeenCalled();
    expect(paddle.updateAddress).toHaveBeenCalledWith("ctm_1", "add_1", {
      countryCode: "US",
      firstLine: "1 Market St",
      secondLine: null,
      city: "San Francisco",
      region: "CA",
      postalCode: "94105",
    });
  });

  it("provisions a Paddle customer and address when the buyer has neither", async () => {
    const paddle = makeProvider();
    mockRepositories.user.findById.mockResolvedValueOnce({ ...baseUser, paddleCustomerId: null });
    mockRepositories.paddleAddress.findByUserAndOrganization.mockResolvedValueOnce(null);
    paddle.createCustomer.mockResolvedValueOnce("ctm_new");
    paddle.createAddress.mockResolvedValueOnce("add_new");

    const result = await new PaddleAccountService(paddle).ensureCustomerAndAddress(buyer, "t_1", {
      ...baseAddress,
      line2: "Suite 5",
    });

    expect(result).toEqual({ customerId: "ctm_new", addressId: "add_new" });
    expect(paddle.createCustomer).toHaveBeenCalledWith("buyer@example.com", "Buyer");
    expect(mockRepositories.user.setPaddleCustomerId).toHaveBeenCalledWith("u_1", "ctm_new");
    expect(paddle.createAddress).toHaveBeenCalledWith("ctm_new", {
      countryCode: "US",
      firstLine: "1 Market St",
      secondLine: "Suite 5",
      city: "San Francisco",
      region: "CA",
      postalCode: "94105",
    });
    expect(mockRepositories.paddleAddress.set).toHaveBeenCalledWith("u_1", "t_1", "add_new");
  });

  it("patches the Paddle customer email when it drifted from the buyer's email", async () => {
    const paddle = makeProvider();
    mockRepositories.user.findById.mockResolvedValueOnce(baseUser);
    mockRepositories.paddleAddress.findByUserAndOrganization.mockResolvedValueOnce(baseMapping);
    paddle.getCustomer.mockResolvedValueOnce({ id: "ctm_1", email: "old@example.com" });

    await new PaddleAccountService(paddle).ensureCustomerAndAddress(buyer, "t_1", baseAddress);

    expect(paddle.updateCustomer).toHaveBeenCalledWith("ctm_1", { email: "buyer@example.com" });
  });

  it("leaves the customer email alone when it differs from the buyer's only in case", async () => {
    const paddle = makeProvider();
    mockRepositories.user.findById.mockResolvedValueOnce(baseUser);
    mockRepositories.paddleAddress.findByUserAndOrganization.mockResolvedValueOnce(baseMapping);
    paddle.getCustomer.mockResolvedValueOnce({ id: "ctm_1", email: "Buyer@Example.com" });

    await new PaddleAccountService(paddle).ensureCustomerAndAddress(buyer, "t_1", baseAddress);

    expect(paddle.updateCustomer).not.toHaveBeenCalled();
  });

  it("recreates the customer when the stored id no longer exists in Paddle", async () => {
    const paddle = makeProvider();
    mockRepositories.user.findById.mockResolvedValueOnce(baseUser);
    mockRepositories.paddleAddress.findByUserAndOrganization.mockResolvedValueOnce(baseMapping);
    paddle.getCustomer.mockResolvedValueOnce(null);
    paddle.createCustomer.mockResolvedValueOnce("ctm_recreated");

    const result = await new PaddleAccountService(paddle).ensureCustomerAndAddress(
      buyer,
      "t_1",
      baseAddress,
    );

    expect(result.customerId).toBe("ctm_recreated");
    expect(paddle.createCustomer).toHaveBeenCalledWith("buyer@example.com", "Buyer");
    expect(mockRepositories.user.setPaddleCustomerId).toHaveBeenCalledWith("u_1", "ctm_recreated");
    expect(paddle.updateAddress).toHaveBeenCalledWith(
      "ctm_recreated",
      "add_1",
      expect.objectContaining({ countryCode: "US" }),
    );
  });

  it("reuses an existing Paddle customer found by email on a create conflict", async () => {
    const paddle = makeProvider();
    mockRepositories.user.findById.mockResolvedValueOnce({ ...baseUser, paddleCustomerId: null });
    mockRepositories.paddleAddress.findByUserAndOrganization.mockResolvedValueOnce(baseMapping);
    paddle.createCustomer.mockRejectedValueOnce(new PaddleProviderError("conflict", "exists"));
    paddle.findCustomerByEmail.mockResolvedValueOnce({
      id: "ctm_found",
      email: "buyer@example.com",
    });

    const result = await new PaddleAccountService(paddle).ensureCustomerAndAddress(
      buyer,
      "t_1",
      baseAddress,
    );

    expect(result).toEqual({ customerId: "ctm_found", addressId: "add_1" });
    expect(paddle.findCustomerByEmail).toHaveBeenCalledWith("buyer@example.com");
    expect(mockRepositories.user.setPaddleCustomerId).toHaveBeenCalledWith("u_1", "ctm_found");
  });

  it("maps a create conflict to a 502 when no customer matches the buyer's email", async () => {
    const paddle = makeProvider();
    mockRepositories.user.findById.mockResolvedValueOnce({ ...baseUser, paddleCustomerId: null });
    paddle.createCustomer.mockRejectedValueOnce(new PaddleProviderError("conflict", "exists"));
    paddle.findCustomerByEmail.mockResolvedValueOnce(null);

    await expect(
      new PaddleAccountService(paddle).ensureCustomerAndAddress(buyer, "t_1", baseAddress),
    ).rejects.toMatchObject({
      status: httpStatus.BAD_GATEWAY,
      message: errors.PAYMENT_PROVIDER_UNAVAILABLE,
    });
    expect(mockRepositories.user.setPaddleCustomerId).not.toHaveBeenCalled();
    expect(paddle.createAddress).not.toHaveBeenCalled();
  });

  it("maps a Paddle failure while creating the customer to a 502 and reports it", async () => {
    const paddle = makeProvider();
    mockRepositories.user.findById.mockResolvedValueOnce({ ...baseUser, paddleCustomerId: null });
    paddle.createCustomer.mockRejectedValueOnce(new PaddleProviderError("unavailable", "down"));

    await expect(
      new PaddleAccountService(paddle).ensureCustomerAndAddress(buyer, "t_1", baseAddress),
    ).rejects.toMatchObject({
      status: httpStatus.BAD_GATEWAY,
      message: errors.PAYMENT_PROVIDER_UNAVAILABLE,
    });
    expect(paddle.findCustomerByEmail).not.toHaveBeenCalled();
    expect(mockReportError).toHaveBeenCalledExactlyOnceWith(expect.any(PaddleProviderError), {
      extra: { phase: "paddle_account_paddle", kind: "unavailable" },
    });
  });

  it("maps a Paddle failure while saving the address to a 502", async () => {
    const paddle = makeProvider();
    mockRepositories.user.findById.mockResolvedValueOnce(baseUser);
    mockRepositories.paddleAddress.findByUserAndOrganization.mockResolvedValueOnce(baseMapping);
    paddle.getCustomer.mockResolvedValueOnce({ id: "ctm_1", email: "buyer@example.com" });
    paddle.updateAddress.mockRejectedValueOnce(
      new PaddleProviderError("rate_limited", "slow down"),
    );

    await expect(
      new PaddleAccountService(paddle).ensureCustomerAndAddress(buyer, "t_1", baseAddress),
    ).rejects.toMatchObject({
      status: httpStatus.BAD_GATEWAY,
      message: errors.PAYMENT_PROVIDER_UNAVAILABLE,
    });
  });

  it("creates and stores a new address when Paddle does not know the mapped one", async () => {
    const paddle = makeProvider();
    mockRepositories.user.findById.mockResolvedValueOnce(baseUser);
    mockRepositories.paddleAddress.findByUserAndOrganization.mockResolvedValueOnce(baseMapping);
    paddle.getCustomer.mockResolvedValueOnce({ id: "ctm_1", email: "buyer@example.com" });
    paddle.updateAddress.mockResolvedValueOnce(null);
    paddle.createAddress.mockResolvedValueOnce("add_recreated");

    const result = await new PaddleAccountService(paddle).ensureCustomerAndAddress(
      buyer,
      "t_1",
      baseAddress,
    );

    expect(result).toEqual({ customerId: "ctm_1", addressId: "add_recreated" });
    expect(paddle.createAddress).toHaveBeenCalledExactlyOnceWith(
      "ctm_1",
      expect.objectContaining({ countryCode: "US", firstLine: "1 Market St" }),
    );
    expect(mockRepositories.paddleAddress.set).toHaveBeenCalledExactlyOnceWith(
      "u_1",
      "t_1",
      "add_recreated",
    );
  });

  it("maps a Paddle failure while replacing an unknown address to a 502 and keeps the mapping", async () => {
    const paddle = makeProvider();
    mockRepositories.user.findById.mockResolvedValueOnce(baseUser);
    mockRepositories.paddleAddress.findByUserAndOrganization.mockResolvedValueOnce(baseMapping);
    paddle.getCustomer.mockResolvedValueOnce({ id: "ctm_1", email: "buyer@example.com" });
    paddle.updateAddress.mockResolvedValueOnce(null);
    paddle.createAddress.mockRejectedValueOnce(new PaddleProviderError("unavailable", "down"));

    await expect(
      new PaddleAccountService(paddle).ensureCustomerAndAddress(buyer, "t_1", baseAddress),
    ).rejects.toMatchObject({
      status: httpStatus.BAD_GATEWAY,
      message: errors.PAYMENT_PROVIDER_UNAVAILABLE,
    });
    expect(mockRepositories.paddleAddress.set).not.toHaveBeenCalled();
  });

  it("passes the 404 through unchanged when the buyer no longer exists", async () => {
    const paddle = makeProvider();
    mockRepositories.user.findById.mockResolvedValueOnce(null);

    await expect(
      new PaddleAccountService(paddle).ensureCustomerAndAddress(buyer, "t_1", baseAddress),
    ).rejects.toMatchObject({ status: httpStatus.NOT_FOUND, message: errors.NOT_FOUND });
    expect(paddle.createCustomer).not.toHaveBeenCalled();
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it("maps an unexpected non-provider error to a 500 and reports it", async () => {
    const paddle = makeProvider();
    const unexpected = new Error("boom");
    mockRepositories.user.findById.mockResolvedValueOnce(baseUser);
    mockRepositories.paddleAddress.findByUserAndOrganization.mockResolvedValueOnce(baseMapping);
    paddle.getCustomer.mockRejectedValueOnce(unexpected);

    await expect(
      new PaddleAccountService(paddle).ensureCustomerAndAddress(buyer, "t_1", baseAddress),
    ).rejects.toMatchObject({
      status: httpStatus.INTERNAL_SERVER_ERROR,
      message: errors.INTERNAL_SERVER_ERROR,
    });
    expect(mockReportError).toHaveBeenCalledExactlyOnceWith(unexpected, {
      extra: { phase: "paddle_account_unexpected" },
    });
  });
});

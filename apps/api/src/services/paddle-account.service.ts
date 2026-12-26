import type { BillingAddress, User } from "@huglead/db";
import { repositories } from "@huglead/db";
import { errors, httpStatus } from "@huglead/shared/constants";
import { HTTPException } from "hono/http-exception";
import { toPaddleHttpError } from "../lib/payments/paddle-error.js";
import {
  PaddleProviderError,
  type PaddleAddressInput,
  type PaddleProvider,
} from "../lib/payments/paddle-provider.js";

export type PaddleBuyer = Pick<User, "id" | "email" | "name">;

export interface ResolvedPaddleAccount {
  customerId: string;
  addressId: string;
}

function toUpstreamError(err: unknown): HTTPException {
  return toPaddleHttpError(err, "paddle_account");
}

function toAddressInput(address: BillingAddress): PaddleAddressInput {
  return {
    countryCode: address.country,
    firstLine: address.line1,
    secondLine: address.line2,
    city: address.city,
    region: address.state,
    postalCode: address.postalCode,
  };
}

export class PaddleAccountService {
  public constructor(private readonly paddle: PaddleProvider) {}

  public async ensureCustomerAndAddress(
    buyer: PaddleBuyer,
    organizationId: string,
    address: BillingAddress,
  ): Promise<ResolvedPaddleAccount> {
    try {
      const customerId = await this.ensureCustomer(buyer);
      const addressId = await this.ensureAddress(buyer.id, customerId, organizationId, address);

      return { customerId, addressId };
    } catch (err) {
      throw toUpstreamError(err);
    }
  }

  private async ensureCustomer(buyer: PaddleBuyer): Promise<string> {
    const user = await repositories.user.findById(buyer.id);

    if (user === null) {
      throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
    }

    const storedCustomerId = user.paddleCustomerId;

    if (storedCustomerId === null) {
      return this.createAndPersistCustomer(buyer);
    }

    const existing = await this.paddle.getCustomer(storedCustomerId);

    if (existing === null) {
      return this.createAndPersistCustomer(buyer);
    }

    if (existing.email.toLowerCase() !== buyer.email.toLowerCase()) {
      await this.paddle.updateCustomer(storedCustomerId, { email: buyer.email });
    }

    return storedCustomerId;
  }

  private async createAndPersistCustomer(buyer: PaddleBuyer): Promise<string> {
    let customerId: string;

    try {
      customerId = await this.paddle.createCustomer(buyer.email, buyer.name);
    } catch (err) {
      if (err instanceof PaddleProviderError && err.kind === "conflict") {
        const existing = await this.paddle.findCustomerByEmail(buyer.email);

        if (existing === null) {
          throw err;
        }

        customerId = existing.id;
      } else {
        throw err;
      }
    }

    await repositories.user.setPaddleCustomerId(buyer.id, customerId);
    return customerId;
  }

  private async ensureAddress(
    userId: string,
    customerId: string,
    organizationId: string,
    address: BillingAddress,
  ): Promise<string> {
    const input = toAddressInput(address);
    const mapping = await repositories.paddleAddress.findByUserAndOrganization(
      userId,
      organizationId,
    );

    if (mapping !== null) {
      const updated = await this.paddle.updateAddress(customerId, mapping.paddleAddressId, input);

      if (updated !== null) {
        return mapping.paddleAddressId;
      }
    }

    const paddleAddressId = await this.paddle.createAddress(customerId, input);
    await repositories.paddleAddress.set(userId, organizationId, paddleAddressId);
    return paddleAddressId;
  }
}

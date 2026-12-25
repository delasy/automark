import type { BillingAddress } from "@huglead/db";
import { repositories } from "@huglead/db";
import { errors, httpStatus } from "@huglead/shared/constants";
import type { BillingViewInput } from "@huglead/shared/dtos";
import type { UpdateBillingAddressBody } from "@huglead/shared/validators";
import { HTTPException } from "hono/http-exception";

export type BillingView = BillingViewInput;

export class OrganizationBillingService {
  public async getBilling(organizationId: string): Promise<BillingView> {
    const [organization, address] = await Promise.all([
      repositories.organization.findById(organizationId),
      repositories.billingAddress.findByOrganization(organizationId),
    ]);

    if (!organization) {
      throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
    }

    return { address };
  }

  public async upsertAddress(
    organizationId: string,
    input: UpdateBillingAddressBody,
  ): Promise<BillingAddress> {
    const organization = await repositories.organization.findById(organizationId);

    if (!organization) {
      throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
    }

    return repositories.billingAddress.upsert(organizationId, {
      name: input.name,
      country: input.country,
      line1: input.line1,
      line2: input.line2,
      city: input.city,
      state: input.state,
      postalCode: input.postalCode,
    });
  }
}

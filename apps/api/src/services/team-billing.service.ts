import type { BillingAddress } from "@automark/db";
import { repositories } from "@automark/db";
import { errors, httpStatus } from "@automark/shared/constants";
import type { BillingViewInput } from "@automark/shared/dtos";
import type { UpdateBillingAddressBody } from "@automark/shared/validators";
import { HTTPException } from "hono/http-exception";

export type BillingView = BillingViewInput;

export class TeamBillingService {
  public async getBilling(teamId: string): Promise<BillingView> {
    const [team, address] = await Promise.all([
      repositories.team.findById(teamId),
      repositories.billingAddress.findByTeam(teamId),
    ]);

    if (!team) {
      throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
    }

    return { address };
  }

  public async upsertAddress(
    teamId: string,
    input: UpdateBillingAddressBody,
  ): Promise<BillingAddress> {
    const team = await repositories.team.findById(teamId);

    if (!team) {
      throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
    }

    return repositories.billingAddress.upsert(teamId, {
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

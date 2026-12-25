import type { Context } from "hono";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { clientIp } from "../middlewares/limiter.middleware.js";
import { requireOrganizationActionOf } from "../middlewares/organization.middleware.js";
import type { SetupRequest } from "../services/setup-request.js";

export async function requireSetupRequest(
  c: Context<AppEnv>,
  organizationId: string,
): Promise<SetupRequest> {
  const user = requireUser(c);
  const { access, viewerRole } = await requireOrganizationActionOf(
    "changeProduct",
    organizationId,
    user.id,
  );

  return { access, ipAddress: clientIp(c), organizationId, user, viewerRole };
}

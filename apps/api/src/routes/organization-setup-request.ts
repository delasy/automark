import type { Context } from "hono";
import { requireUser } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { clientIp } from "../middlewares/limiter.middleware.js";
import { requireOrganizationAdmin } from "../middlewares/organization.middleware.js";
import type { SetupRequest } from "../services/setup-request.js";

export async function requireSetupRequest(
  c: Context<AppEnv>,
  organizationId: string,
): Promise<SetupRequest> {
  const { access, viewerRole } = await requireOrganizationAdmin(c, organizationId);
  return { access, ipAddress: clientIp(c), organizationId, user: requireUser(c), viewerRole };
}

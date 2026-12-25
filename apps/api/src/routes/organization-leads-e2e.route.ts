import type { OpenAPIHono } from "@hono/zod-openapi";
import { type LeadStatus, repositories } from "@huglead/db";
import { httpStatus, time } from "@huglead/shared/constants";
import { env } from "../env.js";
import {
  requireE2eFixtureAccess,
  requireOrganizationIdParam,
  requireUser,
} from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { userLimiter } from "../middlewares/limiter.middleware.js";
import { requireOrganizationOwner } from "../middlewares/organization.middleware.js";

const E2E_LEADS_ROUTE = "/api/e2e/organizations/:organizationId/leads";

interface SeededLead {
  message: string;
  name: string;
  status: LeadStatus;
  text: string;
}

const SEEDED_LEADS: readonly SeededLead[] = [
  {
    message: "Hi Robin, saw you asked how to stop missing invoices. Worth a look?",
    name: "Robin Vale",
    status: "ready",
    text: "How do you all stop missing invoices?",
  },
  {
    message: "Hi Sam, saw you asked for a simpler way to send reminders. Worth a look?",
    name: "Sam Hollis",
    status: "replied",
    text: "Is there a simpler way to send reminders?",
  },
];

async function seedProduct(organizationId: string): Promise<string> {
  const existing = await repositories.product.findByOrganizationId(organizationId);

  if (existing !== null) {
    return existing.id;
  }

  const id = crypto.randomUUID();
  await repositories.product.createIfOrganizationHasNone({
    id,
    name: "Seeded product",
    organizationId,
    url: `https://${organizationId}.example`,
  });
  await repositories.product.update(id, { status: "ready" });

  return id;
}

async function seedLead(
  organizationId: string,
  productId: string,
  { message, name, status, text }: SeededLead,
): Promise<void> {
  const key = crypto.randomUUID();
  const profileUrl = `https://reddit.com/user/${key}`;
  const { ids } = await repositories.signal.insertMissing("reddit", [
    {
      authorProfileUrl: profileUrl,
      externalId: key,
      kind: "asking",
      postedAt: new Date(),
      text,
      url: `https://reddit.com/comments/${key}`,
    },
  ]);

  const person = await repositories.person.upsert(profileUrl, {
    company: null,
    email: null,
    enrichedAt: new Date(),
    location: null,
    name,
    role: null,
  });

  for (const topSignalId of ids) {
    const { lead } = await repositories.lead.upsertForPerson({
      organizationId,
      personKey: profileUrl,
      productId,
      topScore: 80,
      topSignalId,
    });
    await repositories.lead.update(lead.id, {
      channel: "direct",
      messages: { direct: { subject: null, templateVersion: 1, text: message } },
      personId: person.id,
      status,
    });
  }
}

export function registerOrganizationLeadsE2eRoute(app: OpenAPIHono<AppEnv>): void {
  if (!env.E2E) {
    return;
  }

  app.put(E2E_LEADS_ROUTE, userLimiter(time.ONE_MINUTE, 60), async (c) => {
    requireUser(c);
    requireE2eFixtureAccess(c);

    const organizationId = requireOrganizationIdParam(c);
    await requireOrganizationOwner(c, organizationId);

    const productId = await seedProduct(organizationId);
    await Promise.all(SEEDED_LEADS.map((lead) => seedLead(organizationId, productId, lead)));

    return c.json({ success: true as const }, httpStatus.OK);
  });
}

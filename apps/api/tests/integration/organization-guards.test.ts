import { errors, httpStatus } from "@huglead/shared/constants";
import type { ErrorResponse, OrganizationRosterResponse } from "@huglead/shared/dtos";
import { afterAll, describe, expect, it, vi } from "vitest";
import { sessionClient, type SessionTestUser } from "../helpers/session-client.js";

const { mockGetSession } = vi.hoisted(() => ({
  mockGetSession: vi.fn<() => Promise<unknown>>(),
}));

vi.mock("../../src/lib/auth.js", () => ({
  auth: {
    api: { getSession: async () => ({ headers: new Headers(), response: await mockGetSession() }) },
    handler: vi.fn(),
  },
}));

const { app } = await import("../../src/app.js");
const { prisma } = await import("@huglead/db");
const { endPlan, removeSeededOrganizations, seedPaidOrganization } =
  await import("../helpers/organization-roster.js");

const web = sessionClient(app, mockGetSession);

async function readRoster(user: SessionTestUser, organizationId: string): Promise<Response> {
  return web(user, "GET", `/organizations/${organizationId}/members`);
}

async function errorMessage(res: Response): Promise<string> {
  return ((await res.json()) as ErrorResponse).message;
}

afterAll(async () => {
  await removeSeededOrganizations();
});

describe("organization guards on the request after a change (integration)", () => {
  it("refuses a member with 404 NOT_FOUND on the request after they're removed from the organization", async () => {
    const { organizationId, member } = await seedPaidOrganization();
    expect((await readRoster(member, organizationId)).status).toBe(httpStatus.OK);

    await prisma.organizationMember.deleteMany({ where: { organizationId, userId: member.id } });
    const res = await readRoster(member, organizationId);

    expect(res.status).toBe(httpStatus.NOT_FOUND);
    expect(await errorMessage(res)).toBe(errors.NOT_FOUND);
  });

  it("refuses a member with 402 ORGANIZATION_ACCESS_RESTRICTED on the request after the organization's plan lapses", async () => {
    const organization = await seedPaidOrganization();
    expect((await readRoster(organization.member, organization.organizationId)).status).toBe(
      httpStatus.OK,
    );

    await endPlan(organization);
    const res = await readRoster(organization.member, organization.organizationId);

    expect(res.status).toBe(httpStatus.PAYMENT_REQUIRED);
    expect(await errorMessage(res)).toBe(errors.ORGANIZATION_ACCESS_RESTRICTED);
  });

  it("still shows the owner the roster of an organization whose plan has lapsed", async () => {
    const organization = await seedPaidOrganization();
    await endPlan(organization);

    const res = await readRoster(organization.owner, organization.organizationId);

    expect(res.status).toBe(httpStatus.OK);
    const body = (await res.json()) as OrganizationRosterResponse;
    expect(body.data.members.map((member) => member.userId).toSorted()).toEqual(
      [organization.owner, organization.admin, organization.member].map(({ id }) => id).toSorted(),
    );
  });
});

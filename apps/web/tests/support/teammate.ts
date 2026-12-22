import { e2e, httpStatus } from "@automark/shared/constants";
import {
  InviteTokenResponseSchema,
  TeamInviteResponseSchema,
  type AssignableTeamRole,
} from "@automark/shared/dtos";
import { request, type APIRequestContext } from "@playwright/test";
import * as z from "zod";
import { apiBaseUrl, expect, webOrigin } from "../fixtures";
import { uniqueSuffix } from "./unique";

const TEAMMATE_EMAIL_PREFIX = "e2e-teammate-";

const SessionUserSchema = z.object({ user: z.object({ email: z.string(), id: z.string() }) });

export interface Teammate {
  apiRequest: APIRequestContext;
  name: string;
  userId: string;
}

function uniqueEmail(): string {
  return `${TEAMMATE_EMAIL_PREFIX}${uniqueSuffix()}@example.com`;
}

async function signedUpContext(email: string): Promise<APIRequestContext> {
  const { name, password } = e2e.CROSS_ACCOUNT_TEST_USER;
  const ctx = await request.newContext({
    baseURL: apiBaseUrl,
    extraHTTPHeaders: {
      Origin: webOrigin,
      [e2e.TEAM_FIXTURE_ACCESS_HEADER]: e2e.TEAM_FIXTURE_ACCESS_VALUE,
    },
  });

  try {
    const signUp = await ctx.post("/api/auth/sign-up/email", { data: { email, name, password } });
    expect(signUp.ok(), `signing up the teammate failed: ${await signUp.text()}`).toBeTruthy();

    const signIn = await ctx.post("/api/auth/sign-in/email", { data: { email, password } });
    expect(signIn.ok(), `signing in the teammate failed: ${await signIn.text()}`).toBeTruthy();

    return ctx;
  } catch (error) {
    await ctx.dispose();
    throw error;
  }
}

export async function signUpThrowawayAccount(): Promise<APIRequestContext> {
  return signedUpContext(uniqueEmail());
}

export async function inviteTokenViaApi(
  inviterRequest: APIRequestContext,
  inviteId: string,
): Promise<string> {
  const read = await inviterRequest.get(`/api/e2e/invites/${inviteId}/token`);
  expect(read.status(), `reading the invite's token failed: ${await read.text()}`).toBe(
    httpStatus.OK,
  );
  return InviteTokenResponseSchema.parse(await read.json()).data.token;
}

async function ownUserIdViaApi(apiRequest: APIRequestContext, email: string): Promise<string> {
  const res = await apiRequest.get("/api/auth/get-session");
  expect(res.status(), `loading the session failed: ${await res.text()}`).toBe(httpStatus.OK);

  const { user } = SessionUserSchema.parse(await res.json());
  expect(user.email, "the session belongs to another account").toBe(email);
  return user.id;
}

export async function addTeammate(
  ownerRequest: APIRequestContext,
  teamId: string,
): Promise<Teammate> {
  const email = uniqueEmail();
  const mateRequest = await signedUpContext(email);

  try {
    const userId = await ownUserIdViaApi(mateRequest, email);

    const invited = await ownerRequest.post(`/api/teams/${teamId}/invites`, {
      data: { email, role: "member" },
    });
    expect(invited.status(), `inviting the teammate failed: ${await invited.text()}`).toBe(
      httpStatus.CREATED,
    );
    const inviteId = TeamInviteResponseSchema.parse(await invited.json()).data.id;

    const token = await inviteTokenViaApi(ownerRequest, inviteId);

    const accepted = await mateRequest.post(`/api/invites/${token}/accept`);
    expect(accepted.status(), `accepting the invite failed: ${await accepted.text()}`).toBe(
      httpStatus.OK,
    );

    return { apiRequest: mateRequest, name: e2e.CROSS_ACCOUNT_TEST_USER.name, userId };
  } catch (error) {
    await mateRequest.dispose();
    throw error;
  }
}

export async function setTeammateRole(
  ownerRequest: APIRequestContext,
  teamId: string,
  mate: Teammate,
  role: AssignableTeamRole,
): Promise<void> {
  const res = await ownerRequest.patch(`/api/teams/${teamId}/members/${mate.userId}`, {
    data: { role },
  });
  expect(res.status(), `making the teammate ${role} failed: ${await res.text()}`).toBe(
    httpStatus.OK,
  );
}

async function removeMember(
  ownerRequest: APIRequestContext,
  teamId: string,
  userId: string,
): Promise<void> {
  const res = await ownerRequest.delete(`/api/teams/${teamId}/members/${userId}`);
  expect(res.status(), `removing the teammate failed: ${await res.text()}`).toBe(httpStatus.OK);
}

export async function removeTeammate(
  ownerRequest: APIRequestContext,
  teamId: string,
  mate: Teammate,
): Promise<void> {
  try {
    await removeMember(ownerRequest, teamId, mate.userId);
  } finally {
    await mate.apiRequest.dispose();
  }
}

import { prisma } from "@huglead/db";
import {
  CREDENTIAL_PROVIDER_ID,
  errors,
  GOOGLE_PROVIDER_ID,
  httpStatus,
  routes,
} from "@huglead/shared/constants";
import type { LoginMethod } from "@huglead/shared/dtos";
import { postSignInPath, withReturnPath } from "@huglead/shared/utils";
import { HTTPException } from "hono/http-exception";
import { magicLink } from "../constants/magic-link.constant.js";
import { env } from "../env.js";
import { auth } from "../lib/auth.js";
import { runInBackground } from "../lib/background.js";
import { reportError } from "../lib/error-reporting.js";
import { revokeGoogleAccountTokens } from "../lib/google-account-revoke.js";
import { magicLinkSendThrottle } from "../lib/magic-link-throttle.js";

export class AccountService {
  public async resolveLoginMethod(
    email: string,
    headers: Headers,
    returnPath?: string,
  ): Promise<LoginMethod> {
    const user = await prisma.user.findUnique({
      where: { email },
      select: { accounts: { select: { providerId: true, password: true } } },
    });

    const hasPassword = user?.accounts.some(
      (account) => account.providerId === CREDENTIAL_PROVIDER_ID && account.password !== null,
    );

    if (hasPassword === true) {
      return "password";
    }

    if (!(await magicLinkSendThrottle.tryAcquire(email))) {
      throw new HTTPException(httpStatus.TOO_MANY_REQUESTS, { message: errors.TOO_MANY_REQUESTS });
    }

    if (!user) {
      return "no_account";
    }

    runInBackground(this.sendMagicLink(email, headers, returnPath), { stage: "magic-link-send" });
    return "magic_link_sent";
  }

  private async sendMagicLink(
    email: string,
    requestHeaders: Headers,
    returnPath: string | undefined,
  ): Promise<void> {
    const headers = new Headers(requestHeaders);
    headers.set("content-type", "application/json");
    headers.delete("content-length");

    try {
      const response = await auth.handler(
        new Request(`${env.BASE_URL}${magicLink.SEND_PATH}`, {
          method: "POST",
          headers,
          body: JSON.stringify({
            email,
            callbackURL: `${env.APP_URL}${postSignInPath(returnPath)}`,
            errorCallbackURL: `${env.APP_URL}${withReturnPath(routes.login, returnPath)}`,
          }),
        }),
      );

      if (!response.ok) {
        throw new Error(`Magic-link sign-in returned ${response.status}`);
      }
    } catch (err) {
      reportError(err, { extra: { stage: "magic-link-send" } });
    }
  }

  public async setPassword(userId: string, newPassword: string, headers: Headers): Promise<void> {
    const existing = await prisma.account.findFirst({
      where: { userId, providerId: CREDENTIAL_PROVIDER_ID, password: { not: null } },
      select: { id: true },
    });

    if (existing) {
      throw new HTTPException(httpStatus.CONFLICT, { message: errors.CONFLICT });
    }

    await auth.api.setPassword({ body: { newPassword }, headers });
  }

  public async disconnectGoogle(userId: string, headers: Headers): Promise<void> {
    const googleAccounts = await prisma.account.findMany({
      where: { userId, providerId: GOOGLE_PROVIDER_ID },
      select: { id: true, accessToken: true, refreshToken: true },
    });

    if (googleAccounts.length === 0) {
      throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
    }

    await revokeGoogleAccountTokens(googleAccounts, "google-disconnect-revoke");

    for (const account of googleAccounts) {
      await auth.api.unlinkAccount({ body: { accountId: account.id }, headers });
    }
  }
}

export const accountService = new AccountService();

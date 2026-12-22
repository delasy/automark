import type { Account } from "@automark/db";
import { revokeGoogleToken } from "./auth-google-revoke.js";
import { reportError } from "./error-reporting.js";

type RevocableGoogleAccount = Pick<Account, "id" | "accessToken" | "refreshToken">;

export async function revokeGoogleAccountTokens(
  accounts: RevocableGoogleAccount[],
  stage: string,
): Promise<void> {
  await Promise.all(
    accounts.map(async (account) => {
      const token = account.refreshToken ?? account.accessToken;

      if (!token) {
        return;
      }

      try {
        await revokeGoogleToken(token);
      } catch (err) {
        reportError(err, {
          extra: {
            stage,
            accountId: account.id,
          },
        });
      }
    }),
  );
}

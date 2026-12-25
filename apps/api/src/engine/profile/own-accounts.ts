import { ownAccountNames, type Product } from "@huglead/db";
import type { OwnAccountName } from "@huglead/shared/dtos";
import type { SocialAccounts } from "@huglead/shared/utils";

type OwnAccounts = Product["ownAccounts"];
type CompanyAccounts = Pick<SocialAccounts, "companyLinkedinUrl" | "companyXHandle">;

const COMPANY_ACCOUNTS: ReadonlySet<OwnAccountName> = new Set<keyof CompanyAccounts>([
  "companyLinkedinUrl",
  "companyXHandle",
]);

export function savedAccounts(stored: OwnAccounts, saved: Partial<SocialAccounts>): OwnAccounts {
  return {
    companyLinkedinUrl: stored.companyLinkedinUrl,
    companyXHandle: stored.companyXHandle,
    personalLinkedinUrl: stored.personalLinkedinUrl,
    personalXHandle: stored.personalXHandle,
    ...saved,
    confirmed: ownAccountNames.filter((name) => {
      const account = saved[name];
      return account === undefined ? stored.confirmed.includes(name) : account !== null;
    }),
  };
}

export function withFoundAccounts(accounts: OwnAccounts, found: CompanyAccounts): OwnAccounts {
  return {
    ...accounts,
    companyLinkedinUrl: found.companyLinkedinUrl,
    companyXHandle: found.companyXHandle,
    confirmed: accounts.confirmed.filter((name) => !COMPANY_ACCOUNTS.has(name)),
  };
}

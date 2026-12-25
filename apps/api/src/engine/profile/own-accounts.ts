import { ownAccountNames, type Product } from "@huglead/db";
import type { OwnAccountName } from "@huglead/shared/dtos";
import type { SocialAccounts } from "@huglead/shared/utils";

type OwnAccounts = Product["ownAccounts"];
type CompanyAccounts = Pick<SocialAccounts, "companyLinkedinUrl" | "companyXHandle">;

const COMPANY_ACCOUNTS: ReadonlySet<OwnAccountName> = new Set<keyof CompanyAccounts>([
  "companyLinkedinUrl",
  "companyXHandle",
]);

export function savedAccounts(accounts: SocialAccounts): OwnAccounts {
  return { ...accounts, confirmed: ownAccountNames.filter((name) => accounts[name] !== null) };
}

export function withFoundAccounts(accounts: OwnAccounts, found: CompanyAccounts): OwnAccounts {
  return {
    ...accounts,
    companyLinkedinUrl: found.companyLinkedinUrl,
    companyXHandle: found.companyXHandle,
    confirmed: accounts.confirmed.filter((name) => !COMPANY_ACCOUNTS.has(name)),
  };
}

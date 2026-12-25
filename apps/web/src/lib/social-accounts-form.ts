import type { ProductDto } from "@huglead/shared/dtos";
import { confirmedAccounts, type SocialAccounts } from "@huglead/shared/utils";
import { ownAccountSchemas, type UpdateProductBody } from "@huglead/shared/validators";
import * as z from "zod";
import { pickFields } from "./changed-fields";

const nameList = new Intl.ListFormat("en-GB", { style: "long", type: "conjunction" });

type AccountSchema = z.ZodType<string, string>;

function optionalAccountSchema(schema: AccountSchema) {
  return z
    .string()
    .trim()
    .transform((text, context) => {
      if (text === "") {
        return null;
      }

      const account = schema.safeParse(text);

      if (account.success) {
        return account.data;
      }

      context.addIssue({ code: "custom", message: account.error.issues[0]?.message });
      return z.NEVER;
    });
}

export const SocialAccountsFormSchema = z.object({
  companyLinkedinUrl: optionalAccountSchema(ownAccountSchemas.companyLinkedinUrl),
  companyXHandle: optionalAccountSchema(ownAccountSchemas.companyXHandle),
  personalLinkedinUrl: optionalAccountSchema(ownAccountSchemas.personalLinkedinUrl),
  personalXHandle: optionalAccountSchema(ownAccountSchemas.personalXHandle),
});

export type SocialAccountsFormValues = z.input<typeof SocialAccountsFormSchema>;

export const EMPTY_ACCOUNTS: SocialAccountsFormValues = {
  companyLinkedinUrl: "",
  companyXHandle: "",
  personalLinkedinUrl: "",
  personalXHandle: "",
};

export function writtenAccounts(accounts: SocialAccounts): SocialAccountsFormValues {
  return {
    companyLinkedinUrl: accounts.companyLinkedinUrl ?? "",
    companyXHandle: accounts.companyXHandle ?? "",
    personalLinkedinUrl: accounts.personalLinkedinUrl ?? "",
    personalXHandle: accounts.personalXHandle ?? "",
  };
}

export function toSocialAccountsFormValues({
  ownAccounts,
}: Pick<ProductDto, "ownAccounts">): SocialAccountsFormValues {
  return writtenAccounts(confirmedAccounts(ownAccounts));
}

export function socialAccountsChangesSchema(
  saved: SocialAccountsFormValues,
): z.ZodType<UpdateProductBody, SocialAccountsFormValues> {
  return SocialAccountsFormSchema.transform((accounts) => ({
    ownAccounts: pickFields(accounts, (name) => (accounts[name] ?? "") !== saved[name]),
  }));
}

export function foundAccounts(
  { ownAccounts }: Pick<ProductDto, "ownAccounts">,
  typed: Partial<SocialAccountsFormValues>,
): Partial<SocialAccountsFormValues> | null {
  const { confirmed } = ownAccounts;
  const written = writtenAccounts(ownAccounts);
  const found = pickFields(
    written,
    (name) =>
      written[name] !== "" && !confirmed.includes(name) && (typed[name] ?? "").trim() === "",
  );

  return Object.keys(found).length === 0 ? null : found;
}

export function accountNameList(accounts: Partial<SocialAccountsFormValues>): string {
  const { companyLinkedinUrl, companyXHandle, personalLinkedinUrl, personalXHandle } = accounts;
  const pages = [companyLinkedinUrl, personalLinkedinUrl]
    .filter((url) => url !== undefined)
    .map((url) => url.replace("https://", ""));
  const handles = [companyXHandle, personalXHandle]
    .filter((handle) => handle !== undefined)
    .map((handle) => `@${handle}`);

  return nameList.format([...pages, ...handles]);
}

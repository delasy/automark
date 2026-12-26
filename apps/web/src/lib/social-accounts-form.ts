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

export interface AccountField {
  label: string;
  name: keyof SocialAccountsFormValues;
  placeholder: string;
  readsText: string;
}

const ON_X = "Replies, mentions and new followers";

export const companyAccountFields: readonly AccountField[] = [
  {
    label: "Company LinkedIn",
    name: "companyLinkedinUrl",
    placeholder: "linkedin.com/company/acme",
    readsText: "Comments and reactions on its posts, and up to 50 followers a month",
  },
  { label: "Company X", name: "companyXHandle", placeholder: "@acme", readsText: ON_X },
];

export const personalAccountFields: readonly AccountField[] = [
  {
    label: "Your LinkedIn",
    name: "personalLinkedinUrl",
    placeholder: "linkedin.com/in/you",
    readsText: "Comments and reactions on your posts",
  },
  { label: "Your X", name: "personalXHandle", placeholder: "@you", readsText: ON_X },
];

function writtenPage(url: string | null): string {
  return (url ?? "").replace("https://", "");
}

export function writtenAccounts(accounts: SocialAccounts): SocialAccountsFormValues {
  return {
    companyLinkedinUrl: writtenPage(accounts.companyLinkedinUrl),
    companyXHandle: accounts.companyXHandle ?? "",
    personalLinkedinUrl: writtenPage(accounts.personalLinkedinUrl),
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
  return SocialAccountsFormSchema.transform((accounts) => {
    const written = writtenAccounts(accounts);
    return { ownAccounts: pickFields(accounts, (name) => written[name] !== saved[name]) };
  });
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
  const pages = [companyLinkedinUrl, personalLinkedinUrl].filter((page) => page !== undefined);
  const handles = [companyXHandle, personalXHandle]
    .filter((handle) => handle !== undefined)
    .map((handle) => `@${handle}`);

  return nameList.format([...pages, ...handles]);
}

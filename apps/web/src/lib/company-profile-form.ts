import { industries, productLimits } from "@huglead/shared/constants";
import type { ProductDto } from "@huglead/shared/dtos";
import { visibleTextSchema, type UpdateProductBody } from "@huglead/shared/validators";
import * as z from "zod";
import { changedFields } from "./changed-fields";
import { EMPTY_ACCOUNTS, SocialAccountsFormSchema, writtenAccounts } from "./social-accounts-form";
import { writtenTextListSchema } from "./visible-text-list";

function requiredTextSchema(maxLength: number, missing: string) {
  return z.string().trim().min(1, missing).pipe(visibleTextSchema(maxLength));
}

export const CompanyProfileFormSchema = z.object({
  name: requiredTextSchema(productLimits.name.MAX_LENGTH, "Enter your company's name"),
  industry: z.string().min(1, "Choose an industry"),
  description: requiredTextSchema(
    productLimits.description.MAX_LENGTH,
    "Describe what you sell and who it is for",
  ),
  keyFeatures: writtenTextListSchema(productLimits.keyFeatures, "Add at least one key feature"),
  socialProof: writtenTextListSchema(productLimits.socialProof),
  ...SocialAccountsFormSchema.shape,
});

export type CompanyProfileFormValues = z.input<typeof CompanyProfileFormSchema>;
export type CompanyProfile = z.output<typeof CompanyProfileFormSchema>;

const EMPTY_PROFILE: CompanyProfileFormValues = {
  name: "",
  industry: "",
  description: "",
  keyFeatures: [],
  socialProof: [],
  ...EMPTY_ACCOUNTS,
};

export function websiteHost(website: string): string {
  return new URL(website).hostname.replace(/^www\./, "");
}

export function toCompanyProfileFormValues(product: ProductDto | null): CompanyProfileFormValues {
  if (product === null) {
    return EMPTY_PROFILE;
  }

  const { name, ownAccounts, website } = product;
  const isNamedAfterWebsite = website !== null && websiteHost(website) === name;

  return {
    name: isNamedAfterWebsite ? "" : name,
    industry: product.industry ?? "",
    description: product.description ?? "",
    keyFeatures: product.keyFeatures,
    socialProof: product.socialProof,
    ...writtenAccounts(ownAccounts),
  };
}

export function toSavedProfileFormValues(product: ProductDto): CompanyProfileFormValues {
  return { ...toCompanyProfileFormValues(product), name: product.name };
}

export function toCompanyProfileUpdate(profile: Partial<CompanyProfile>): UpdateProductBody {
  const { companyLinkedinUrl, companyXHandle, personalLinkedinUrl, personalXHandle, ...company } =
    profile;

  return companyLinkedinUrl === undefined ||
    companyXHandle === undefined ||
    personalLinkedinUrl === undefined ||
    personalXHandle === undefined
    ? company
    : {
        ...company,
        ownAccounts: { companyLinkedinUrl, companyXHandle, personalLinkedinUrl, personalXHandle },
      };
}

export function companyProfileChangesSchema(
  saved: CompanyProfileFormValues,
): z.ZodType<UpdateProductBody, CompanyProfileFormValues> {
  return z
    .custom<CompanyProfileFormValues>()
    .transform((typed) => changedFields(saved, typed))
    .pipe(CompanyProfileFormSchema.partial())
    .transform(toCompanyProfileUpdate);
}

interface IndustryOption {
  label: string;
  value: string;
}

export function industryOptions(current: string): IndustryOption[] {
  const known: readonly string[] = industries;
  const names = current === "" || known.includes(current) ? known : [current, ...known];

  return names.map((name) => ({ label: name, value: name }));
}

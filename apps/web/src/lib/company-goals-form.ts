import { productLimits } from "@huglead/shared/constants";
import { CampaignGoalSchema, MessageToneSchema, type ProductDto } from "@huglead/shared/dtos";
import * as z from "zod";
import { writtenTextListSchema } from "./visible-text-list";

export const CompanyGoalsFormSchema = z.object({
  painPoints: writtenTextListSchema(productLimits.painPoints),
  campaignGoal: z
    .string()
    .pipe(z.enum(CampaignGoalSchema.enum, { error: "Choose what you want from an answer" })),
  tone: z.string().pipe(z.enum(MessageToneSchema.enum, { error: "Choose how you want to sound" })),
});

export type CompanyGoalsFormValues = z.input<typeof CompanyGoalsFormSchema>;
export type CompanyGoals = z.output<typeof CompanyGoalsFormSchema>;

export function toCompanyGoalsFormValues(product: ProductDto | null): CompanyGoalsFormValues {
  return {
    painPoints: product?.painPoints ?? [],
    campaignGoal: product?.campaignGoal ?? "",
    tone: product?.tone ?? "",
  };
}

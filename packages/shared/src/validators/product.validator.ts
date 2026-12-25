import { BuyingEventSchema } from "@huglead/storage-values";
import * as z from "zod";
import { productLimits } from "../constants/product.constant.js";
import { onboardingSteps } from "../constants/route.constant.js";
import { visibleTextListSchema, visibleTextSchema } from "./visible-text.validator.js";

export const SaveOnboardingStepBodySchema = z.object({ step: z.enum(onboardingSteps) });

export type SaveOnboardingStepBody = z.infer<typeof SaveOnboardingStepBodySchema>;

export const UpdateProductBodySchema = z
  .object({
    name: visibleTextSchema(productLimits.name.MAX_LENGTH).optional(),
    website: z.string().trim().min(1).max(productLimits.website.MAX_LENGTH).nullable().optional(),
    description: visibleTextSchema(productLimits.description.MAX_LENGTH).nullable().optional(),
    offer: visibleTextSchema(productLimits.offer.MAX_LENGTH).optional(),
    idealCustomer: visibleTextSchema(productLimits.idealCustomer.MAX_LENGTH).optional(),
    voice: visibleTextSchema(productLimits.voice.MAX_LENGTH).optional(),
    painPoints: visibleTextListSchema(productLimits.painPoints).optional(),
    exclusions: visibleTextListSchema(productLimits.exclusions).optional(),
    industry: visibleTextSchema(productLimits.industry.MAX_LENGTH).nullable().optional(),
    keyFeatures: visibleTextListSchema(productLimits.keyFeatures).optional(),
    socialProof: visibleTextListSchema(productLimits.socialProof).optional(),
    trackedEvents: z
      .array(BuyingEventSchema)
      .max(BuyingEventSchema.options.length)
      .transform((events) => BuyingEventSchema.options.filter((event) => events.includes(event)))
      .optional(),
  })
  .refine((changes) => Object.values(changes).some((value) => value !== undefined), {
    error: "Provide at least one field to update",
  });

export type UpdateProductBody = z.infer<typeof UpdateProductBodySchema>;

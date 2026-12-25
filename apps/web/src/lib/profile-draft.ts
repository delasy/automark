import type { ProfileDraftDto } from "@huglead/shared/dtos";
import type { CompanyProfileFormValues } from "./company-profile-form";

type WrittenDraft = Extract<ProfileDraftDto, { status: "written" }>["draft"];

export type ProfileDraftRefusal = Extract<ProfileDraftDto, { status: "refused" }>["reason"];

export type DraftedFields = Pick<
  CompanyProfileFormValues,
  "description" | "industry" | "keyFeatures" | "socialProof"
>;

export const profileDraftRefusalText: Readonly<Record<ProfileDraftRefusal, string>> = {
  limit_reached: "You've reached today's limit. Try again tomorrow, or write it yourself.",
  not_allowed: "This needs an active plan. You can still write it yourself.",
  not_ready: "Your profile is being written already. Try again in a few minutes.",
  not_understood:
    "Your website doesn't say clearly what you sell. Describe it in a sentence or two below, then try again.",
  unavailable: "That didn't work, and nothing was changed. Try again in a few minutes.",
};

export function draftedFields(before: DraftedFields, draft: WrittenDraft): DraftedFields {
  return {
    description: draft.description,
    industry: draft.industry,
    keyFeatures: draft.keyFeatures.length === 0 ? before.keyFeatures : draft.keyFeatures,
    socialProof: draft.socialProof.length === 0 ? before.socialProof : draft.socialProof,
  };
}

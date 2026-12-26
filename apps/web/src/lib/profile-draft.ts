import type { ProfileDraftDto } from "@huglead/shared/dtos";
import type { CompanyProfileFormValues } from "./company-profile-form";

type WrittenDraft = Extract<ProfileDraftDto, { status: "written" }>["draft"];

export type ProfileDraftRefusal = Extract<ProfileDraftDto, { status: "refused" }>["reason"];

export type DraftedFields = Pick<
  CompanyProfileFormValues,
  "description" | "industry" | "keyFeatures" | "socialProof"
>;

const profileDraftRefusalText: Readonly<Record<ProfileDraftRefusal, string>> = {
  limit_reached: "You've reached today's limit. Try again tomorrow, or write it yourself.",
  not_allowed: "This needs an active plan. You can still write it yourself.",
  not_ready: "Your profile is being written already. Try again in a few minutes.",
  not_understood:
    "Your website doesn't say clearly what you sell. Describe it in a sentence or two below, then try again.",
  unavailable: "That didn't work, and nothing was changed. Try again in a few minutes.",
};

interface ProfileDraftState {
  host: string;
  isUnread: boolean;
  isWriting: boolean;
  refusal: ProfileDraftRefusal | null;
}

export function profileDraftNote({ host, isUnread, isWriting, refusal }: ProfileDraftState) {
  if (isWriting) {
    return {
      isProblem: false,
      text: `Reading ${host} and writing your profile. This can take a minute.`,
    };
  }

  if (isUnread && (refusal === null || refusal === "not_understood")) {
    return { isProblem: true, text: `We couldn't read ${host}. Describe what you sell below.` };
  }

  return refusal === null
    ? { isProblem: false, text: `Huglead can read ${host} and write this for you.` }
    : { isProblem: true, text: profileDraftRefusalText[refusal] };
}

export function draftedFields(before: DraftedFields, draft: WrittenDraft): DraftedFields {
  return {
    description: draft.description,
    industry: draft.industry,
    keyFeatures: draft.keyFeatures.length === 0 ? before.keyFeatures : draft.keyFeatures,
    socialProof: draft.socialProof.length === 0 ? before.socialProof : draft.socialProof,
  };
}

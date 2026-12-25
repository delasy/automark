import { errors } from "@huglead/shared/constants";
import type { ProductAnalysisDto } from "@huglead/shared/dtos";
import { ApiError } from "./api-response";

type AnalysisRefusal = Extract<ProductAnalysisDto, { status: "refused" }>["reason"];

export type OnboardingRefusal = AnalysisRefusal | "organization_limit";

interface RefusalHelp {
  keepsWebsite: boolean;
  message: string;
  offersForm: boolean;
}

const refusalsByError: ReadonlyMap<string, OnboardingRefusal> = new Map([
  [errors.ORGANIZATION_LIMIT_REACHED, "organization_limit"],
  [errors.WEBSITE_NOT_FOUND, "not_found"],
  [errors.WEBSITE_NOT_PUBLIC, "not_public"],
]);

export const refusalHelp: Readonly<Record<OnboardingRefusal, RefusalHelp>> = {
  limit_reached: {
    keepsWebsite: true,
    message:
      "You've reached today's limit for analyzing websites. Try again tomorrow, or fill in your company profile yourself now.",
    offersForm: true,
  },
  not_allowed: {
    keepsWebsite: true,
    message:
      "We can't analyze a website for this organization. You can fill in your company profile yourself.",
    offersForm: true,
  },
  not_found: {
    keepsWebsite: true,
    message:
      "We couldn't find this website. Check the address, or fill in your company profile yourself if the site isn't live yet.",
    offersForm: true,
  },
  not_public: {
    keepsWebsite: false,
    message:
      "This isn't a public website. Check the address, or fill in your company profile yourself.",
    offersForm: true,
  },
  not_ready: {
    keepsWebsite: true,
    message: "Another analysis is still running. Try again in a minute.",
    offersForm: true,
  },
  organization_limit: {
    keepsWebsite: false,
    message:
      "You can't start another organization yet. Finish setting up the ones you haven't paid for first.",
    offersForm: false,
  },
};

export function onboardingRefusalOf(err: unknown): OnboardingRefusal | null {
  return err instanceof ApiError ? (refusalsByError.get(err.message) ?? null) : null;
}

import type { ProductDto } from "@huglead/shared/dtos";

const EMPTY_PRODUCT: ProductDto = {
  id: "4d9f6a0e-7c1b-4b59-9a3f-2f6f0f1f7a11",
  name: "",
  website: null,
  status: "needs_description",
  isSetupDelayed: false,
  isWebsiteUnread: false,
  description: null,
  offer: "",
  idealCustomer: "",
  voice: "",
  painPoints: [],
  exclusions: [],
  competitors: [],
  industry: null,
  keyFeatures: [],
  socialProof: [],
  campaignGoal: null,
  tone: null,
  ownAccounts: {
    companyLinkedinUrl: null,
    companyXHandle: null,
    personalLinkedinUrl: null,
    personalXHandle: null,
    confirmed: [],
  },
  onboardingStep: "profile",
  preview: null,
  trackedEvents: [],
  targetTitles: [],
  targetIndustries: [],
  targetLocations: [],
  targetCompanyTypes: [],
  targetCompanySizes: [],
  keywords: [],
  keywordSuggestions: [],
  createdAt: "2026-01-01T00:00:00.000Z",
};

export function productFixture(product: Partial<ProductDto> = {}): ProductDto {
  return { ...EMPTY_PRODUCT, ...product };
}

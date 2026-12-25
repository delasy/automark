export const onboardingSteps = [
  "website",
  "profile",
  "goals",
  "customer",
  "titles",
  "companies",
  "exclusions",
  "signals",
  "keywords",
  "competitors",
  "review",
  "leads",
  "address",
  "payment",
] as const;

export type OnboardingStep = (typeof onboardingSteps)[number];

export type SignupStep = "choice" | "email" | "profile" | "review" | "success";

export const routes = {
  account: "/account",
  accountApproveEmail: "/account/approve-email",
  changelog: "/changelog",
  connect: "/connect",
  dashboard: "/dashboard",
  forgotPassword: "/forgot-password",
  home: "/",
  invite: (token: string) => `/invite/${token}`,
  login: "/login",
  loginLinkSent: "/login-link-sent",
  oauthConsent: "/oauth/consent",
  oauthError: "/oauth/error",
  oauthSignIn: "/oauth/sign-in",
  onboarding: "/onboarding",
  onboardingNewOrganization: "/onboarding?new=true",
  onboardingOrganization: (organizationId: string) =>
    `/onboarding?organization=${encodeURIComponent(organizationId)}`,
  onboardingPayment: (organizationId: string) =>
    `/onboarding?organization=${encodeURIComponent(organizationId)}&step=payment`,
  pricing: "/pricing",
  privacy: "/privacy",
  refunds: "/refunds",
  resetPassword: "/reset-password",
  robotsTxt: "/robots.txt",
  signup: "/signup",
  sitemapXml: "/sitemap.xml",
  organizationBilling: (organizationSlug: string) => `/${organizationSlug}/settings/billing`,
  organizationConnect: (organizationSlug: string) => `/${organizationSlug}/connect`,
  organizationHome: (organizationSlug: string) => `/${organizationSlug}`,
  organizationMembers: (organizationSlug: string) => `/${organizationSlug}/settings/members`,
  organizationPath: (organizationSlug: string, segments: readonly string[]) =>
    segments.length === 0 ? `/${organizationSlug}` : `/${organizationSlug}/${segments.join("/")}`,
  organizationSettings: (organizationSlug: string) => `/${organizationSlug}/settings`,
  terms: "/terms",
} as const;

export const accountQueryParams = {
  EMAIL_CHANGED: "email-changed",
  EMAIL_CHANGED_VALUE: "1",
} as const;

export const authQueryParams = {
  RETURN_PATH: "next",
} as const;

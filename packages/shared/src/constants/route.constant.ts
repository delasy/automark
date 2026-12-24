export type OnboardingStep = "address" | "payment";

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
  onboardingTeam: (teamId: string) => `/onboarding?team=${encodeURIComponent(teamId)}`,
  pricing: "/pricing",
  privacy: "/privacy",
  refunds: "/refunds",
  resetPassword: "/reset-password",
  robotsTxt: "/robots.txt",
  signup: "/signup",
  sitemapXml: "/sitemap.xml",
  teamBilling: (teamSlug: string) => `/${teamSlug}/settings/billing`,
  teamConnect: (teamSlug: string) => `/${teamSlug}/connect`,
  teamHome: (teamSlug: string) => `/${teamSlug}`,
  teamMembers: (teamSlug: string) => `/${teamSlug}/settings/members`,
  teamPath: (teamSlug: string, segments: readonly string[]) =>
    segments.length === 0 ? `/${teamSlug}` : `/${teamSlug}/${segments.join("/")}`,
  teamSettings: (teamSlug: string) => `/${teamSlug}/settings`,
  terms: "/terms",
} as const;

export const accountQueryParams = {
  EMAIL_CHANGED: "email-changed",
  EMAIL_CHANGED_VALUE: "1",
} as const;

export const authQueryParams = {
  RETURN_PATH: "next",
} as const;

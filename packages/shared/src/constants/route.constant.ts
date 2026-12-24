export const onboardingSteps = ["details", "plan", "address", "payment"] as const;

export type OnboardingStep = (typeof onboardingSteps)[number];

export type SignupStep = "choice" | "email" | "profile" | "review" | "success";

export const routes = {
  account: "/account",
  accountApproveEmail: "/account/approve-email",
  changelog: "/changelog",
  dashboard: "/dashboard",
  forgotPassword: "/forgot-password",
  home: "/",
  invite: (token: string) => `/invite/${token}`,
  login: "/login",
  loginLinkSent: "/login-link-sent",
  oauthConsent: "/oauth/consent",
  oauthSignIn: "/oauth/sign-in",
  onboarding: "/onboarding",
  onboardingNewTeam: "/onboarding?new=1",
  onboardingTeam: (teamId: string, step?: OnboardingStep) => {
    const query = [`team=${encodeURIComponent(teamId)}`];

    if (step !== undefined) {
      query.push(`step=${step}`);
    }

    return `/onboarding?${query.join("&")}`;
  },
  pricing: "/pricing",
  privacy: "/privacy",
  resetPassword: "/reset-password",
  robotsTxt: "/robots.txt",
  signup: "/signup",
  sitemapXml: "/sitemap.xml",
  teamBilling: (teamSlug: string) => `/${teamSlug}/settings/billing`,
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

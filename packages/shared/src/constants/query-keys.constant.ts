export const queryKeys = {
  billing: (organizationId: string) => ["organizations", organizationId, "billing"] as const,
  connectedAccounts: () => ["account", "connected-accounts"] as const,
  invitePreview: (token: string) => ["invites", token, "preview"] as const,
  oauthClient: (clientId: string) => ["oauth-client", clientId] as const,
  onboardingState: (organizationId: string) =>
    ["organizations", organizationId, "onboarding"] as const,
  organizationsRoot: () => ["organizations"] as const,
  organizationLast: (userId: string) => ["organizations", userId, "last"] as const,
  organizationMembers: (organizationId: string) =>
    ["organizations", organizationId, "members"] as const,
  organizationPlan: (organizationId: string) =>
    ["organizations", organizationId, "subscription"] as const,
  organizations: (userId: string) => ["organizations", userId] as const,
  organizationSlugAvailable: (slug: string, excludeOrganizationId: string | null) =>
    ["organizations", "slug-available", slug, excludeOrganizationId] as const,
  visitorSession: () => ["visitor-session"] as const,
} as const;

export type QueryKey = ReturnType<(typeof queryKeys)[keyof typeof queryKeys]>;

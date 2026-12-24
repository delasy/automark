export const queryKeys = {
  billing: (teamId: string) => ["teams", teamId, "billing"] as const,
  connectedAccounts: () => ["account", "connected-accounts"] as const,
  invitePreview: (token: string) => ["invites", token, "preview"] as const,
  oauthClient: (clientId: string) => ["oauth-client", clientId] as const,
  onboardingState: (teamId: string) => ["teams", teamId, "onboarding"] as const,
  onboardingTeamSuggestion: () => ["account", "onboarding-team-suggestion"] as const,
  teamsRoot: () => ["teams"] as const,
  teamLast: (userId: string) => ["teams", userId, "last"] as const,
  teamMembers: (teamId: string) => ["teams", teamId, "members"] as const,
  teamPlan: (teamId: string) => ["teams", teamId, "subscription"] as const,
  teams: (userId: string) => ["teams", userId] as const,
  teamSlugAvailable: (slug: string, excludeTeamId: string | null) =>
    ["teams", "slug-available", slug, excludeTeamId] as const,
  visitorSession: () => ["visitor-session"] as const,
} as const;

export type QueryKey = ReturnType<(typeof queryKeys)[keyof typeof queryKeys]>;

import type { LeadStatus } from "@huglead/storage-values";

export const queryKeys = {
  billing: (organizationId: string) => ["organizations", organizationId, "billing"] as const,
  companySearch: (organizationId: string, query: string) =>
    ["organizations", organizationId, "companies", query] as const,
  companyXAccount: (organizationId: string, company: Readonly<Record<string, string>>) =>
    ["organizations", organizationId, "company-x-account", company] as const,
  connectedAccounts: () => ["account", "connected-accounts"] as const,
  invitePreview: (token: string) => ["invites", token, "preview"] as const,
  keywordsWithoutRoom: (organizationId: string, keywords: readonly string[]) =>
    ["organizations", organizationId, "keywords-without-room", keywords] as const,
  lead: (organizationId: string, leadId: string) =>
    ["organizations", organizationId, "leads", "details", leadId] as const,
  leadDetails: (organizationId: string) =>
    ["organizations", organizationId, "leads", "details"] as const,
  leadList: (organizationId: string, status: LeadStatus | null, page: number) =>
    ["organizations", organizationId, "leads", "list", status, page] as const,
  leadLists: (organizationId: string) =>
    ["organizations", organizationId, "leads", "list"] as const,
  leadPreview: (organizationId: string) =>
    ["organizations", organizationId, "leads", "list", "preview"] as const,
  leadsWaiting: (organizationId: string) =>
    ["organizations", organizationId, "leads", "waiting"] as const,
  messagePreview: (organizationId: string, text: string, leadId: string | null) =>
    ["organizations", organizationId, "messages", "preview", text, leadId] as const,
  messageStyle: (organizationId: string) =>
    ["organizations", organizationId, "messages", "style"] as const,
  oauthClient: (clientId: string) => ["oauth-client", clientId] as const,
  onboardingState: (organizationId: string) =>
    ["organizations", organizationId, "onboarding"] as const,
  organizationsRoot: () => ["organizations"] as const,
  organizationLast: (userId: string) => ["organizations", userId, "last"] as const,
  organizationMembers: (organizationId: string) =>
    ["organizations", organizationId, "members"] as const,
  organizationPlan: (organizationId: string) =>
    ["organizations", organizationId, "subscription"] as const,
  organizationProduct: (organizationId: string) =>
    ["organizations", organizationId, "product"] as const,
  organizations: (userId: string) => ["organizations", userId] as const,
  organizationSlugAvailable: (slug: string, excludeOrganizationId: string | null) =>
    ["organizations", "slug-available", slug, excludeOrganizationId] as const,
  visitorSession: () => ["visitor-session"] as const,
} as const;

export type QueryKey = ReturnType<(typeof queryKeys)[keyof typeof queryKeys]>;

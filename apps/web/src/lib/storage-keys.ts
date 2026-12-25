export const storageKeys = {
  changelogDismissed: "huglead_changelog_dismissed_v1",
  forgotPasswordEmail: "huglead_forgot_password_email",
  posthogConsent: "huglead_posthog_consent",
  sidebarCollapsed: "huglead_sidebar_collapsed_v1",
  staleBuildReloaded: "huglead_chunk_error_reloaded_v1",
} as const;

export type StorageKey = string;

export function organizationPlanActivationPendingKey(organizationId: string): StorageKey {
  return `huglead_organization_plan_activation_pending_v1_${organizationId}`;
}

export function lastOrganizationPageKey(organizationId: string): StorageKey {
  return `huglead_last_organization_page_v1_${organizationId}`;
}

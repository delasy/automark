export const storageKeys = {
  changelogDismissed: "huglead_changelog_dismissed_v1",
  forgotPasswordEmail: "huglead_forgot_password_email",
  onboardingReturnTeam: "huglead_onboarding_return_team_v1",
  posthogConsent: "huglead_posthog_consent",
  sidebarCollapsed: "huglead_sidebar_collapsed_v1",
  staleBuildReloaded: "huglead_chunk_error_reloaded_v1",
} as const;

export type StorageKey = string;

export function teamPlanActivationPendingKey(teamId: string): StorageKey {
  return `huglead_team_plan_activation_pending_v1_${teamId}`;
}

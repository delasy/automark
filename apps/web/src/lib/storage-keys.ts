export const storageKeys = {
  changelogDismissed: "automark_changelog_dismissed_v1",
  forgotPasswordEmail: "automark_forgot_password_email",
  onboardingReturnTeam: "automark_onboarding_return_team_v1",
  posthogConsent: "automark_posthog_consent",
  sidebarCollapsed: "automark_sidebar_collapsed_v1",
  staleBuildReloaded: "automark_chunk_error_reloaded_v1",
} as const;

export type StorageKey = string;

export function teamPlanActivationPendingKey(teamId: string): StorageKey {
  return `automark_team_plan_activation_pending_v1_${teamId}`;
}

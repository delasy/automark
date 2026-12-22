import { safeSessionGetItem, safeSessionSetItem } from "./storage";
import { storageKeys } from "./storage-keys";

export function stashOnboardingReturnTeam(teamId: string): void {
  safeSessionSetItem(storageKeys.onboardingReturnTeam, teamId);
}

export function readOnboardingReturnTeam(): string | undefined {
  return safeSessionGetItem(storageKeys.onboardingReturnTeam) ?? undefined;
}

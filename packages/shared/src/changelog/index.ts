import { initialReleaseEntry } from "./2026-12-22-initial-release.js";
import { restyleAndLogoEntry } from "./2026-12-23-restyle-and-logo.js";
import { fixFirstLeadYieldEntry } from "./2026-12-24-fix-first-lead-yield.js";
import { launchCheckEntry } from "./2026-12-24-launch-check.js";
import { landingFeedbackEntry } from "./2026-12-25-landing-feedback.js";
import { landingFirstLightEntry } from "./2026-12-25-landing-first-light.js";
import { leadsPageEntry } from "./2026-12-25-leads-page.js";
import { messageStyleEntry } from "./2026-12-25-message-style.js";
import { moveMcpSubdomainEntry } from "./2026-12-25-move-mcp-subdomain.js";
import { onboardingLeadPreviewEntry } from "./2026-12-25-onboarding-lead-preview.js";
import { landingReworkEntry } from "./2026-12-26-landing-rework.js";

export interface ChangelogItem {
  id: string;
  title: string;
  description: string;
  version: string;
  date: string;
  body: string;
}

export interface ChangelogCard {
  date: string;
  id: string;
  title: string;
  description: string;
}

const MAX_CHANGELOG_CARDS = 3;

export function compareChangelogItemsDesc(a: ChangelogItem, b: ChangelogItem): number {
  return (
    b.date.localeCompare(a.date) || b.version.localeCompare(a.version, "en", { numeric: true })
  );
}

export const changelogItems: ChangelogItem[] = [
  initialReleaseEntry,
  restyleAndLogoEntry,
  launchCheckEntry,
  fixFirstLeadYieldEntry,
  leadsPageEntry,
  onboardingLeadPreviewEntry,
  landingFirstLightEntry,
  messageStyleEntry,
  moveMcpSubdomainEntry,
  landingFeedbackEntry,
  landingReworkEntry,
].sort(compareChangelogItemsDesc);

const [latestRelease = initialReleaseEntry] = changelogItems;

export const productVersion = latestRelease.version;

export const changelogCards: ChangelogCard[] = changelogItems
  .slice(0, MAX_CHANGELOG_CARDS)
  .map(({ date, description, id, title }) => ({ date, id, title, description }));

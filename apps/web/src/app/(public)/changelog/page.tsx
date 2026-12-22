import { routes } from "@automark/shared/constants";
import type { Metadata } from "next";
import { ChangelogMonthSection } from "../../../components/changelog/ChangelogMonthSection";
import { MinimalPageShell } from "../../../components/layouts/MinimalPageShell";
import { MarketingPageHeader } from "../../../components/marketing/MarketingPageHeader";
import { CHANGELOG_COPY, CHANGELOG_EYEBROW } from "../../../content/marketing-copy";
import { groupChangelogByMonth } from "../../../lib/changelog.util";
import { canonicalPageMetadata } from "../../../lib/site-url";

export const metadata: Metadata = {
  title: CHANGELOG_COPY.title,
  description: CHANGELOG_COPY.description,
  ...canonicalPageMetadata(routes.changelog),
};

const monthGroups = groupChangelogByMonth();

export default function ChangelogPage() {
  return (
    <MinimalPageShell currentPath={routes.changelog} maxWidthClass="max-w-3xl">
      <MarketingPageHeader copy={CHANGELOG_COPY} eyebrow={CHANGELOG_EYEBROW} />

      {monthGroups.map((group) => (
        <ChangelogMonthSection group={group} key={group.label} />
      ))}
    </MinimalPageShell>
  );
}

import { routes } from "@huglead/shared/constants";
import type { Metadata } from "next";
import { ChangelogMonthSection } from "../../../components/changelog/ChangelogMonthSection";
import { MinimalPageShell } from "../../../components/layouts/MinimalPageShell";
import {
  SiteHeaderVisitorButtons,
  SiteHeaderVisitorMenuLogin,
} from "../../../components/layouts/SiteHeaderVisitorActions";
import { MarketingPageHeader } from "../../../components/marketing/MarketingPageHeader";
import { CHANGELOG_COPY } from "../../../content/marketing-copy";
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
    <MinimalPageShell
      className="max-w-240 pt-6 pb-12 md:pt-16 md:pb-20"
      currentPath={routes.changelog}
      headerActions={<SiteHeaderVisitorButtons />}
      headerMenuActions={<SiteHeaderVisitorMenuLogin />}
    >
      <MarketingPageHeader copy={CHANGELOG_COPY} />

      <div className="mt-8 flex flex-col gap-10 md:mt-11 md:gap-12">
        {monthGroups.map((group) => (
          <ChangelogMonthSection group={group} key={group.label} />
        ))}
      </div>
    </MinimalPageShell>
  );
}

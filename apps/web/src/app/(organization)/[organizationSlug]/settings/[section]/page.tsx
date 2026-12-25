import { notFound } from "next/navigation";
import type { ComponentType } from "react";
import { SocialAccountsPage } from "../../../../../components/organizations/accounts/SocialAccountsPage";
import { GoalsPage } from "../../../../../components/organizations/goals/GoalsPage";
import { MessagesPage } from "../../../../../components/organizations/messages/MessagesPage";
import { CompanyProfilePage } from "../../../../../components/organizations/profile/CompanyProfilePage";
import { CompetitorsPage } from "../../../../../components/organizations/targeting/CompetitorsPage";
import { SignalsPage } from "../../../../../components/organizations/targeting/SignalsPage";
import { TargetingPage } from "../../../../../components/organizations/targeting/TargetingPage";

const SECTION_PAGES: ReadonlyMap<string, ComponentType> = new Map([
  ["accounts", SocialAccountsPage],
  ["competitors", CompetitorsPage],
  ["goals", GoalsPage],
  ["messages", MessagesPage],
  ["profile", CompanyProfilePage],
  ["signals", SignalsPage],
  ["targeting", TargetingPage],
]);

export default async function OrganizationSettingsSection({
  params,
}: PageProps<"/[organizationSlug]/settings/[section]">) {
  const { section } = await params;
  const SectionPage = SECTION_PAGES.get(section);

  if (SectionPage === undefined) {
    notFound();
  }

  return <SectionPage />;
}

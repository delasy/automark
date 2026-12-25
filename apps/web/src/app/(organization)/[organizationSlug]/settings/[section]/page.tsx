import { notFound } from "next/navigation";
import type { ComponentType } from "react";
import { GoalsPage } from "../../../../../components/organizations/goals/GoalsPage";
import { CompanyProfilePage } from "../../../../../components/organizations/profile/CompanyProfilePage";

const SECTION_PAGES: ReadonlyMap<string, ComponentType> = new Map([
  ["goals", GoalsPage],
  ["profile", CompanyProfilePage],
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

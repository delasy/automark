import { OrganizationHomePage } from "../../../components/organizations/OrganizationHomePage";

export default async function OrganizationHome({ params }: PageProps<"/[organizationSlug]">) {
  const { organizationSlug } = await params;

  return <OrganizationHomePage organizationSlug={organizationSlug} />;
}

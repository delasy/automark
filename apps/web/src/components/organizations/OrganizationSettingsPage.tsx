"use client";

import { Text } from "@huglead/ui";
import { canManageOrganization } from "../../lib/organization-permissions";
import { useActiveOrganization } from "../../providers/ActiveOrganizationProvider";
import { AccountSection } from "../account/AccountSection";
import { SectionPanel } from "../account/SectionPanel";
import { AppPage } from "../shell/AppPage";
import { OrganizationDeleteSection } from "./OrganizationDeleteSection";
import { OrganizationNameSlugForm } from "./OrganizationNameSlugForm";

export function OrganizationSettingsPage() {
  const organization = useActiveOrganization();
  const canManage = canManageOrganization(organization.viewerRole);

  return (
    <AppPage capped title="General">
      <SectionPanel>
        {canManage ? (
          <AccountSection
            description="Your organization's name, and the slug in its URLs."
            title="Name and slug"
          >
            <OrganizationNameSlugForm
              initialName={organization.name}
              initialSlug={organization.slug}
              key={`${organization.id}-${organization.slug}`}
              organizationId={organization.id}
            />
          </AccountSection>
        ) : (
          <AccountSection
            description="The organization name and URL slug are managed by owners and admins."
            title="Name and slug"
          >
            <div className="flex flex-col gap-0.5">
              <Text className="text-row/5 font-medium wrap-anywhere">{organization.name}</Text>
              <Text className="wrap-anywhere text-fg-muted">{organization.slug}</Text>
            </div>
          </AccountSection>
        )}

        <OrganizationDeleteSection organization={organization} />
      </SectionPanel>
    </AppPage>
  );
}

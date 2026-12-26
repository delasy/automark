"use client";

import { Text } from "@huglead/ui";
import { canManageOrganization } from "../../lib/organization-permissions";
import { useActiveOrganization } from "../../providers/ActiveOrganizationProvider";
import { AccountSection } from "../account/AccountSection";
import { SectionPanel } from "../account/SectionPanel";
import { Note } from "../Note";
import { AppPage } from "../shell/AppPage";
import { OrganizationDeleteSection } from "./OrganizationDeleteSection";
import { OrganizationLogoSection } from "./OrganizationLogoSection";
import { OrganizationNameSlugForm } from "./OrganizationNameSlugForm";
import { OrganizationWebsiteSection } from "./OrganizationWebsiteSection";

export function OrganizationSettingsPage() {
  const organization = useActiveOrganization();
  const canManage = canManageOrganization(organization.viewerRole);

  return (
    <AppPage capped title="Organization settings">
      <div className="flex flex-col gap-3.5">
        {canManage ? null : (
          <Note tone="neutral">Only owners and admins can change these settings.</Note>
        )}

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
            <AccountSection title="Name and slug">
              <div className="flex flex-col gap-0.5">
                <Text className="text-row/5 font-medium wrap-anywhere">{organization.name}</Text>
                <Text className="wrap-anywhere text-fg-muted">{organization.slug}</Text>
              </div>
            </AccountSection>
          )}

          <OrganizationLogoSection canManage={canManage} organization={organization} />

          {organization.onboardingRequired ? null : (
            <OrganizationWebsiteSection canManage={canManage} organization={organization} />
          )}

          <OrganizationDeleteSection organization={organization} />
        </SectionPanel>
      </div>
    </AppPage>
  );
}

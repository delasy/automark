"use client";

import type { OrganizationDto } from "@huglead/shared/dtos";
import { useRemoveOrganizationLogo } from "../../hooks/useRemoveOrganizationLogo";
import { useUploadOrganizationLogo } from "../../hooks/useUploadOrganizationLogo";
import { AccountSection } from "../account/AccountSection";
import { ImageControl } from "../forms/ImageControl";
import { OrganizationTile } from "../OrganizationTile";

type LogoOrganization = Pick<OrganizationDto, "id" | "logoUrl" | "name">;

interface OrganizationLogoSectionProps {
  canManage: boolean;
  organization: LogoOrganization;
}

export function OrganizationLogoSection({
  canManage,
  organization,
}: Readonly<OrganizationLogoSectionProps>) {
  return (
    <AccountSection
      description={canManage ? "Shown next to the organization's name." : undefined}
      title="Logo"
    >
      {canManage ? (
        <OrganizationLogoControl organization={organization} />
      ) : (
        <LargeTile logoUrl={organization.logoUrl} name={organization.name} />
      )}
    </AccountSection>
  );
}

interface OrganizationLogoControlProps {
  organization: LogoOrganization;
}

function OrganizationLogoControl({
  organization: { id, logoUrl, name },
}: Readonly<OrganizationLogoControlProps>) {
  const upload = useUploadOrganizationLogo(id);
  const remove = useRemoveOrganizationLogo(id);

  return (
    <ImageControl
      image={logoUrl}
      kind="logo"
      remove={remove}
      renderImage={(shown) => <LargeTile logoUrl={shown} name={name} />}
      upload={upload}
    />
  );
}

interface LargeTileProps {
  logoUrl: string | null | undefined;
  name: string;
}

function LargeTile({ logoUrl, name }: Readonly<LargeTileProps>) {
  return (
    <OrganizationTile
      className="size-15 text-heading-24 sm:size-16"
      logoUrl={logoUrl}
      name={name}
    />
  );
}

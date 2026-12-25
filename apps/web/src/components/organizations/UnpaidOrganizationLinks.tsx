"use client";

import { routes } from "@huglead/shared/constants";
import { Button } from "@huglead/ui";
import { useOrganizations } from "../../hooks/useOrganizations";

export function UnpaidOrganizationLinks() {
  const { data: organizations } = useOrganizations();
  const unpaid =
    organizations?.filter(
      ({ onboardingRequired, viewerRole }) => onboardingRequired && viewerRole === "owner",
    ) ?? [];

  return (
    <div className="flex min-w-0 basis-full flex-wrap gap-2 pl-7.5">
      {unpaid.map(({ id, name, slug }) => (
        <Button
          className="max-w-full"
          color="neutral"
          href={routes.organizationSettings(slug)}
          key={id}
          size="sm"
          variant="outline"
        >
          <span className="min-w-0 truncate">{name} settings</span>
        </Button>
      ))}
    </div>
  );
}

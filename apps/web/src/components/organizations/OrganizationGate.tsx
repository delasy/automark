"use client";

import { routes } from "@huglead/shared/constants";
import type { OrganizationDto } from "@huglead/shared/dtos";
import { redirect, usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useOrganizations } from "../../hooks/useOrganizations";
import { opensWithoutPlan } from "../../lib/unpaid-access";
import { AppBootSkeleton } from "../layouts/AppBootSkeleton";
import { ActiveOrganizationView } from "./ActiveOrganizationView";
import { OrganizationGateEmptyState } from "./OrganizationGateEmptyState";

interface OrganizationGateProps {
  children: ReactNode;
  organizationSlug: string;
}

function useOpenedOrganization(
  organizations: ReadonlyArray<OrganizationDto> | undefined,
  organizationSlug: string,
): OrganizationDto | undefined {
  const named = organizations?.find(({ slug }) => slug === organizationSlug);
  const [openedId, setOpenedId] = useState(named?.id);

  if (named !== undefined && named.id !== openedId) {
    setOpenedId(named.id);
  }

  const renamed = organizations?.find(({ id }) => id === openedId);

  return named ?? (renamed === undefined ? undefined : { ...renamed, slug: organizationSlug });
}

export function OrganizationGate({ children, organizationSlug }: Readonly<OrganizationGateProps>) {
  const pathname = usePathname();
  const { data: organizations, isPending } = useOrganizations();
  const organization = useOpenedOrganization(organizations, organizationSlug);

  if (isPending) {
    return <AppBootSkeleton />;
  }

  if (organization === undefined) {
    return <OrganizationGateEmptyState />;
  }

  if (organization.onboardingRequired && !opensWithoutPlan(pathname, organization)) {
    redirect(routes.onboardingOrganization(organization.id));
  }

  return <ActiveOrganizationView organization={organization}>{children}</ActiveOrganizationView>;
}

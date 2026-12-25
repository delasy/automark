"use client";

import { routes } from "@huglead/shared/constants";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { useOrganizations } from "../../hooks/useOrganizations";
import { AppBootSkeleton } from "../layouts/AppBootSkeleton";
import { ActiveOrganizationView } from "./ActiveOrganizationView";
import { OrganizationGateEmptyState } from "./OrganizationGateEmptyState";

interface OrganizationGateProps {
  children: ReactNode;
  organizationSlug: string;
}

export function OrganizationGate({ children, organizationSlug }: Readonly<OrganizationGateProps>) {
  const { data: organizations, isPending } = useOrganizations();
  const organization = organizations?.find((candidate) => candidate.slug === organizationSlug);

  if (isPending) {
    return <AppBootSkeleton />;
  }

  if (organization === undefined) {
    return <OrganizationGateEmptyState />;
  }

  if (organization.onboardingRequired) {
    redirect(routes.onboardingOrganization(organization.id));
  }

  return <ActiveOrganizationView organization={organization}>{children}</ActiveOrganizationView>;
}

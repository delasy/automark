"use client";

import { routes } from "@huglead/shared/constants";
import { redirect, usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useOrganizations } from "../../hooks/useOrganizations";
import { opensWithoutPlan } from "../../lib/unpaid-access";
import { AppBootSkeleton } from "../layouts/AppBootSkeleton";
import { ActiveOrganizationView } from "./ActiveOrganizationView";
import { OrganizationGateEmptyState } from "./OrganizationGateEmptyState";

interface OrganizationGateProps {
  children: ReactNode;
  organizationSlug: string;
}

export function OrganizationGate({ children, organizationSlug }: Readonly<OrganizationGateProps>) {
  const pathname = usePathname();
  const { data: organizations, isPending } = useOrganizations();
  const organization = organizations?.find((candidate) => candidate.slug === organizationSlug);

  if (isPending) {
    return <AppBootSkeleton />;
  }

  if (organization === undefined) {
    return <OrganizationGateEmptyState />;
  }

  if (organization.onboardingRequired && !opensWithoutPlan(pathname, organization.slug)) {
    redirect(routes.onboardingOrganization(organization.id));
  }

  return <ActiveOrganizationView organization={organization}>{children}</ActiveOrganizationView>;
}

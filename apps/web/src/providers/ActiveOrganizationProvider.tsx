"use client";

import type { OrganizationDto, OrganizationRole } from "@huglead/shared/dtos";
import { createContext, use, type ReactNode } from "react";

const ActiveOrganizationContext = createContext<OrganizationDto | null>(null);
const ActiveOrganizationRoleContext = createContext<OrganizationRole | null>(null);

interface ActiveOrganizationProviderProps {
  children: ReactNode;
  organization: OrganizationDto;
}

export function ActiveOrganizationProvider({
  children,
  organization,
}: Readonly<ActiveOrganizationProviderProps>) {
  return (
    <ActiveOrganizationContext.Provider value={organization}>
      <ActiveOrganizationRoleContext.Provider value={organization.viewerRole}>
        {children}
      </ActiveOrganizationRoleContext.Provider>
    </ActiveOrganizationContext.Provider>
  );
}

export function useActiveOrganization(): OrganizationDto {
  const ctx = use(ActiveOrganizationContext);

  if (!ctx) {
    throw new Error("useActiveOrganization must be used inside <ActiveOrganizationProvider>");
  }

  return ctx;
}

export function useActiveOrganizationRole(): OrganizationRole {
  const role = use(ActiveOrganizationRoleContext);

  if (role === null) {
    throw new Error("useActiveOrganizationRole must be used inside <ActiveOrganizationProvider>");
  }

  return role;
}

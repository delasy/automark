"use client";

import type { OrganizationDto } from "@huglead/shared/dtos";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { rememberOrganizationPage } from "../lib/last-organization-page";

export function useRememberOrganizationPage({
  id,
  slug,
}: Pick<OrganizationDto, "id" | "slug">): void {
  const pathname = usePathname();
  const search = useSearchParams().toString();

  useEffect(() => {
    rememberOrganizationPage({ id, slug }, pathname, search);
  }, [id, pathname, search, slug]);
}

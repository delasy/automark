"use client";

import { useSearchParams } from "next/navigation";
import { leadsHref, readLeadsView, type LeadsView } from "../lib/leads-view";

interface UseLeadsView {
  show: (next: Partial<LeadsView>) => void;
  view: LeadsView;
}

export function useLeadsView(organizationSlug: string): UseLeadsView {
  const view = readLeadsView(useSearchParams());

  return {
    show: (next) => {
      window.history.pushState(null, "", leadsHref(organizationSlug, next));
    },
    view,
  };
}

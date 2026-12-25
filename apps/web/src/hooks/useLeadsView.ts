"use client";

import { useSearchParams } from "next/navigation";
import { useRef } from "react";
import { leadsHref, readLeadsView, type LeadsView } from "../lib/leads-view";

interface UseLeadsView {
  closeLead: () => void;
  openLead: (leadId: string) => void;
  showStatus: (status: LeadsView["status"]) => void;
  view: LeadsView;
}

export function useLeadsView(organizationSlug: string): UseLeadsView {
  const view = readLeadsView(useSearchParams());
  const isOpenedHere = useRef(false);

  return {
    closeLead: () => {
      if (isOpenedHere.current) {
        isOpenedHere.current = false;
        window.history.back();
        return;
      }

      window.history.replaceState(null, "", leadsHref(organizationSlug, { ...view, leadId: null }));
    },
    openLead: (leadId) => {
      isOpenedHere.current = true;
      window.history.pushState(null, "", leadsHref(organizationSlug, { ...view, leadId }));
    },
    showStatus: (status) => {
      window.history.pushState(null, "", leadsHref(organizationSlug, { status }));
    },
    view,
  };
}

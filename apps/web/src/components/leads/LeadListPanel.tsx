import { cn } from "@huglead/ui";
import type { ReactNode } from "react";
import { LEAD_GRID_CLASS, LEAD_HEAD_CLASS, LEAD_LIST_CLASS } from "./lead-list-styles";

interface LeadListPanelProps {
  children: ReactNode;
  dimmed?: boolean;
}

export function LeadListPanel({ children, dimmed = false }: Readonly<LeadListPanelProps>) {
  return (
    <div
      className={cn(LEAD_GRID_CLASS, "transition-opacity duration-150", dimmed ? "opacity-60" : "")}
    >
      <div aria-hidden="true" className={LEAD_HEAD_CLASS}>
        <span>Contact</span>
        <span>Company</span>
        <span>Signal</span>
        <span className="text-right">Score</span>
        <span>Status</span>
        <span>Found</span>
        <span />
      </div>
      <ul aria-label="Leads" className={LEAD_LIST_CLASS}>
        {children}
      </ul>
    </div>
  );
}

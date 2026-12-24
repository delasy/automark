import { cn } from "@huglead/ui";
import type { ReactNode } from "react";
import { ROSTER_GRID_CLASS, ROSTER_SUBGRID_CLASS } from "./roster-styles";

interface RosterPanelProps {
  children: ReactNode;
}

function RosterHead() {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "h-10 items-center rounded-t-panel bg-bg-elevated px-5 text-dense/4.75 font-medium",
        "text-fg-muted max-md:hidden",
        ROSTER_SUBGRID_CLASS,
      )}
    >
      <span className="col-span-2">Name</span>
      <span>Email</span>
      <span>Role</span>
    </div>
  );
}

export function RosterPanel({ children }: Readonly<RosterPanelProps>) {
  return (
    <div className={cn("rounded-panel bg-bg shadow-panel md:grid", ROSTER_GRID_CLASS)}>
      <RosterHead />
      <ul className={ROSTER_SUBGRID_CLASS}>{children}</ul>
    </div>
  );
}

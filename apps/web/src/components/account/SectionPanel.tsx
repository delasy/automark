import type { ReactNode } from "react";

interface SectionPanelProps {
  children: ReactNode;
}

export function SectionPanel({ children }: Readonly<SectionPanelProps>) {
  return (
    <div className="flex flex-col rounded-panel bg-bg px-4.5 shadow-panel sm:px-7">{children}</div>
  );
}

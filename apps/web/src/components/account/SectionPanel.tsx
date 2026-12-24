import type { ReactNode } from "react";

interface SectionPanelProps {
  children: ReactNode;
}

export function SectionPanel({ children }: Readonly<SectionPanelProps>) {
  return (
    <div className="@container flex flex-col rounded-panel bg-bg shadow-panel">{children}</div>
  );
}

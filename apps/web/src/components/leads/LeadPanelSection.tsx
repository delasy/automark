import { Heading } from "@huglead/ui";
import type { ReactNode } from "react";

interface LeadPanelSectionProps {
  children: ReactNode;
  title?: string;
}

export function LeadPanelSection({ children, title }: Readonly<LeadPanelSectionProps>) {
  return (
    <section className="border-t border-border px-4 py-5 sm:px-5">
      {title === undefined ? null : (
        <Heading level={3} className="mb-3 text-sm/5 font-semibold tracking-normal">
          {title}
        </Heading>
      )}
      {children}
    </section>
  );
}

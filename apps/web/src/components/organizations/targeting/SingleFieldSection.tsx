import type { ReactNode } from "react";
import { AccountSection } from "../../account/AccountSection";

interface SingleFieldSectionProps {
  children: ReactNode;
  description: string;
  title: string;
}

export function SingleFieldSection({
  children,
  description,
  title,
}: Readonly<SingleFieldSectionProps>) {
  return (
    <AccountSection description={description} title={title}>
      <div className="flex flex-col gap-5 [&>:first-child>[data-group-label]]:sr-only">
        {children}
      </div>
    </AccountSection>
  );
}

import { cn, Heading } from "@automark/ui";
import type { ReactNode } from "react";

interface TeamSettingsLayoutProps {
  action?: ReactNode;
  children: ReactNode;
  title: string;
}

export function TeamSettingsLayout({ action, children, title }: Readonly<TeamSettingsLayoutProps>) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col px-2 py-2 sm:px-4">
      <header
        className={cn(
          "mb-6 flex flex-col items-start gap-3",
          "sm:flex-row sm:items-center sm:justify-between sm:gap-4",
        )}
      >
        <Heading className="text-2xl" level={1}>
          {title}
        </Heading>

        {action}
      </header>

      {children}
    </div>
  );
}

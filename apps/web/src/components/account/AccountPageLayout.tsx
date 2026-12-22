import { cn, Heading, Text } from "@automark/ui";
import type { ReactNode } from "react";

interface AccountPageLayoutProps {
  action?: ReactNode;
  children: ReactNode;
  description?: ReactNode;
  title: string;
}

type AccountPageHeaderProps = Omit<AccountPageLayoutProps, "children">;

function AccountPageHeader({ action, description, title }: Readonly<AccountPageHeaderProps>) {
  return (
    <header
      className={cn(
        "flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4",
        action === undefined && description === undefined ? "mb-1.5" : "mb-6",
      )}
    >
      <div className="flex min-w-0 flex-col gap-1.5">
        <Heading className="text-2xl" level={1}>
          {title}
        </Heading>

        {description === undefined ? null : (
          <Text className="text-pretty text-fg-muted">{description}</Text>
        )}
      </div>

      {action === undefined ? null : <div className="shrink-0">{action}</div>}
    </header>
  );
}

export function AccountPageLayout({
  action,
  children,
  description,
  title,
}: Readonly<AccountPageLayoutProps>) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col px-2 py-2 sm:px-4">
      <AccountPageHeader action={action} description={description} title={title} />

      {children}
    </div>
  );
}

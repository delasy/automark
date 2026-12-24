import { cn, Subheading, Text } from "@huglead/ui";
import type { ReactNode } from "react";
import { InfoPopover } from "../InfoPopover";

interface AccountSectionProps {
  children: ReactNode;
  description?: string;
  info?: string;
  title: string;
}

export function AccountSection({
  children,
  description,
  info,
  title,
}: Readonly<AccountSectionProps>) {
  return (
    <div className="group/section @container">
      <section
        className={cn(
          "grid gap-x-10 gap-y-5 border-t border-border py-6.5 group-first/section:border-t-0",
          "@xl:grid-cols-[200px_minmax(0,1fr)]",
        )}
      >
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-1">
            <Subheading level={5} className="text-sm">
              {title}
            </Subheading>

            {info === undefined ? null : <InfoPopover topic={title}>{info}</InfoPopover>}
          </div>

          {description === undefined ? null : <Text className="text-fg-muted">{description}</Text>}
        </div>

        <div className="flex flex-col gap-6">{children}</div>
      </section>
    </div>
  );
}

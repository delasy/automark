import { Heading } from "@huglead/ui";
import type { ReactNode } from "react";
import { marketingHeadingClassName } from "./marketing-type.constant";

interface MarketingSplitBlockProps {
  aside?: ReactNode;
  children: ReactNode;
  id: string;
  name: string;
}

export function MarketingSplitBlock({
  aside,
  children,
  id,
  name,
}: Readonly<MarketingSplitBlockProps>) {
  const headingId = `${id}-heading`;

  return (
    <section
      aria-labelledby={headingId}
      className="grid gap-x-12 gap-y-5 border-t border-border-sky py-10 md:grid-cols-3"
      id={id}
    >
      <div className="flex min-w-0 flex-col gap-2">
        <Heading className={marketingHeadingClassName(24)} id={headingId} level={2}>
          {name}
        </Heading>
        {aside}
      </div>

      <div className="flex min-w-0 flex-col gap-4 md:col-span-2">{children}</div>
    </section>
  );
}

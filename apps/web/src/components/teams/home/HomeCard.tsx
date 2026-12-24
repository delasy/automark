import { ChevronRightIcon } from "@heroicons/react/24/outline";
import { cn, Link, Subheading, Text } from "@huglead/ui";
import type { ComponentType, ReactNode } from "react";

interface HomeCardProps {
  children: ReactNode;
  href: string;
  icon: ComponentType<{ className?: string }>;
  linkLabel: string;
  title: string;
}

export function HomeCard({
  children,
  href,
  icon: Icon,
  linkLabel,
  title,
}: Readonly<HomeCardProps>) {
  return (
    <article
      className={cn(
        "relative grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 rounded-panel bg-bg px-4.5 py-4",
        "shadow-panel lg:min-h-56.5 lg:grid-cols-1 lg:grid-rows-[auto_1fr_auto] lg:px-5.5 lg:py-5",
      )}
    >
      <div className="flex items-center gap-2.25">
        <Icon className="size-4.75 shrink-0 text-accent" />
        <Subheading className="text-row/5 font-medium text-fg-soft" level={3}>
          {title}
        </Subheading>
      </div>

      <div className="col-span-2 flex min-w-0 flex-col lg:col-span-1">{children}</div>

      <Link
        className={cn(
          "col-start-2 row-start-1 flex items-center gap-1.25 text-sm/5 font-medium",
          "after:absolute after:inset-0 after:rounded-panel focus-visible:outline-none",
          "focus-visible:after:outline-2 focus-visible:after:outline-offset-2",
          "focus-visible:after:outline-accent lg:col-start-1 lg:row-start-3 lg:mt-4.5",
        )}
        href={href}
      >
        {linkLabel}
        <ChevronRightIcon className="size-3.75 shrink-0" />
      </Link>
    </article>
  );
}

interface HomeCardFactProps {
  detail: ReactNode;
  value: string;
}

export function HomeCardFact({ detail, value }: Readonly<HomeCardFactProps>) {
  return (
    <>
      <p
        className={cn(
          "mt-2.5 text-title/6.75 font-semibold wrap-anywhere text-fg",
          "lg:mt-3.5 lg:text-heading-26 lg:tracking-heading",
        )}
      >
        {value}
      </p>
      <Text className="mt-0.5 text-sm/5 text-fg-muted lg:mt-0.75">{detail}</Text>
    </>
  );
}

export function HomeCardFactSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="mt-2.5 flex h-6.75 items-center lg:mt-3.5 lg:h-7.75">
        <div className="skeleton h-5 w-24 rounded-chip lg:h-6" />
      </div>
      <div className="mt-0.5 flex h-5 items-center lg:mt-0.75">
        <div className="skeleton h-3.5 w-48 max-w-full rounded-chip" />
      </div>
    </div>
  );
}

interface HomeCardFailureProps {
  children: string;
}

export function HomeCardFailure({ children }: Readonly<HomeCardFailureProps>) {
  return <Text className="mt-2.5 text-row/5.5 text-fg-soft lg:mt-3.5">{children}</Text>;
}

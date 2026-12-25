import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import type { LeadListDto, LeadStatus } from "@huglead/shared/dtos";
import { ButtonIcon, Text } from "@huglead/ui";
import { leadsHref } from "../../lib/leads-view";

interface LeadListPagerProps {
  list: Pick<LeadListDto, "leads" | "page" | "pageSize" | "total">;
  organizationSlug: string;
  status: LeadStatus | null;
}

interface PagerLinkProps {
  direction: "Next" | "Previous";
  href: string | null;
}

function PagerLink({ direction, href }: Readonly<PagerLinkProps>) {
  const icon = direction === "Next" ? <ChevronRightIcon /> : <ChevronLeftIcon />;
  const label = `${direction} page`;

  return href === null ? (
    <ButtonIcon aria-label={label} disabled size="md">
      {icon}
    </ButtonIcon>
  ) : (
    <ButtonIcon aria-label={label} href={href} prefetch={false} size="md">
      {icon}
    </ButtonIcon>
  );
}

export function LeadListPager({
  list: { leads, page, pageSize, total },
  organizationSlug,
  status,
}: Readonly<LeadListPagerProps>) {
  if (total <= pageSize) {
    return null;
  }

  const first = (page - 1) * pageSize + 1;
  const last = first + leads.length - 1;
  const hrefOf = (next: number) => leadsHref(organizationSlug, { page: next, status });

  return (
    <nav
      aria-label="Pages"
      className="flex items-center justify-between border-t border-border py-2 pr-3 pl-4 md:pl-5"
    >
      <Text className="text-dense/4.75 text-fg-muted tabular-nums">
        {first}–{last} of {total}
      </Text>
      <div className="flex gap-1">
        <PagerLink direction="Previous" href={page > 1 ? hrefOf(page - 1) : null} />
        <PagerLink direction="Next" href={last < total ? hrefOf(page + 1) : null} />
      </div>
    </nav>
  );
}

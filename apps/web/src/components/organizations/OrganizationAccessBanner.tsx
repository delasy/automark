"use client";

import { ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { routes } from "@huglead/shared/constants";
import { Button, cn, Text } from "@huglead/ui";
import { usePathname } from "next/navigation";
import { useActiveOrganization } from "../../providers/ActiveOrganizationProvider";

interface AccessNoteProps {
  action: string;
  href: string;
  message: string;
}

export function OrganizationAccessBanner() {
  const { accessState, id, onboardingRequired, slug, viewerRole } = useActiveOrganization();
  const pathname = usePathname();
  const billingHref = routes.organizationBilling(slug);

  if (onboardingRequired) {
    return pathname === routes.organizationHome(slug) ? null : (
      <AccessNote
        action="Finish setup"
        href={routes.onboardingOrganization(id)}
        message="Huglead starts finding leads once this organization is set up."
      />
    );
  }

  if (accessState !== "restricted" || viewerRole !== "owner" || pathname === billingHref) {
    return null;
  }

  return (
    <AccessNote
      action="Go to billing"
      href={billingHref}
      message="Access is limited until your subscription is active again."
    />
  );
}

function AccessNote({ action, href, message }: Readonly<AccessNoteProps>) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-2.75 gap-y-2.5 rounded-note bg-warning-note",
        "py-2.5 pr-3 pl-3.5",
      )}
    >
      <ExclamationTriangleIcon className="size-4.75 shrink-0 text-warning-ink" />
      <Text className="min-w-0 flex-1 text-warning-ink">{message}</Text>
      <Button className="shrink-0 max-sm:w-full" color="primary" href={href} size="sm">
        {action}
      </Button>
    </div>
  );
}

import {
  AdjustmentsHorizontalIcon,
  ChatBubbleLeftEllipsisIcon,
  FunnelIcon,
  LinkIcon,
  MagnifyingGlassIcon,
  PauseIcon,
} from "@heroicons/react/24/outline";
import { routes } from "@huglead/shared/constants";
import type { LeadActivity, LeadStatus } from "@huglead/shared/dtos";
import { Button } from "@huglead/ui";
import type { ComponentProps } from "react";
import { leadsHref } from "../../lib/leads-view";
import { EmptyState } from "../EmptyState";

interface LeadsEmptyStateProps {
  activity: LeadActivity;
  framed: boolean;
  organizationSlug: string;
  status: LeadStatus | null;
}

type EmptyStateCopy = Pick<ComponentProps<typeof EmptyState>, "body" | "icon" | "title"> & {
  connect?: string;
};

const EMPTY_COPY: Record<LeadActivity, EmptyStateCopy> = {
  not_described: {
    body: "Connect your assistant and tell it what you sell. Huglead then looks for people who need it.",
    connect: "Connect your assistant",
    icon: LinkIcon,
    title: "No leads yet",
  },
  needs_description: {
    body: "Your website doesn't say enough about what you sell. Describe it to your assistant to start the search.",
    connect: "Open Connect",
    icon: ChatBubbleLeftEllipsisIcon,
    title: "Tell Huglead more",
  },
  reading_website: {
    body: "This takes a minute or two. Then the first leads show up here.",
    icon: AdjustmentsHorizontalIcon,
    title: "Setting up your searches",
  },
  searching: {
    body: "The first searches are running. People show up here as soon as they are found.",
    icon: MagnifyingGlassIcon,
    title: "Looking for leads",
  },
  watching: {
    body: "Huglead keeps searching. New leads show up here.",
    icon: MagnifyingGlassIcon,
    title: "No new leads",
  },
  paused: {
    body: "No new leads arrive while the search is paused.",
    icon: PauseIcon,
    title: "Search paused",
  },
};

export function LeadsEmptyState({
  activity,
  framed,
  organizationSlug,
  status,
}: Readonly<LeadsEmptyStateProps>) {
  if (status !== null) {
    return (
      <EmptyState
        action={
          <Button href={leadsHref(organizationSlug, {})} variant="outline">
            Show all leads
          </Button>
        }
        body={
          status === "hidden"
            ? "Leads who work at your company or don't match your targeting move here."
            : "Leads move here as their status changes."
        }
        framed={framed}
        icon={FunnelIcon}
        title={status === "hidden" ? "No hidden leads" : "No leads with this status"}
      />
    );
  }

  const { connect, ...copy } = EMPTY_COPY[activity];

  return (
    <EmptyState
      {...copy}
      framed={framed}
      action={
        connect === undefined ? undefined : (
          <Button href={routes.organizationConnect(organizationSlug)}>{connect}</Button>
        )
      }
    />
  );
}

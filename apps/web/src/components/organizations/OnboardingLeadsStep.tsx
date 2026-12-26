"use client";

import { queryKeys } from "@huglead/shared/constants";
import type { LeadDetailsDto, LeadPreviewDto } from "@huglead/shared/dtos";
import { Button, Text } from "@huglead/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useBeforeDeadline } from "../../hooks/useBeforeDeadline";
import { useLeadPreview } from "../../hooks/useLeadPreview";
import { useOnboardingStepViewed } from "../../hooks/useOnboardingStepViewed";
import {
  previewLines,
  previewOutcomeOf,
  withDecision,
  type PreviewOutcome,
} from "../../lib/lead-preview";
import type { OnboardingProgressState } from "../../lib/onboarding-progress";
import { PreviewLeadRow } from "../leads/PreviewLeadRow";
import { LoadErrorRetry } from "../LoadErrorRetry";
import { LoadingRing } from "../LoadingRing";
import { OnboardingChecklist } from "./OnboardingChecklist";
import { OnboardingStepLoader } from "./OnboardingStepLoader";
import { OnboardingStepShell } from "./OnboardingStepShell";

interface OnboardingLeadsStepProps {
  isStarting: boolean;
  onBack: (() => void) | null;
  onContinue: () => void;
  onRetry: () => void;
  organizationId: string;
  progress: OnboardingProgressState | null;
}

interface StepCopy {
  description: string;
  heading: string;
}

const YOUR_LEADS = "Your first leads";

const COPY: Readonly<Record<PreviewOutcome, StepCopy>> = {
  failed: {
    description:
      "Something went wrong on our side. You can still subscribe, and the full search starts then.",
    heading: "We couldn't search for leads",
  },
  found: {
    description:
      "Reject anyone who isn't a fit, and we'll learn from it. Subscribe to get a message for each of the others.",
    heading: YOUR_LEADS,
  },
  none: {
    description:
      "Nobody fit in the first few minutes. The full search starts once you subscribe, with any changes you make now.",
    heading: "No leads yet",
  },
  searching: {
    description: "Each person shows up here once we find them.",
    heading: "Looking for your first leads",
  },
};

const STILL_SEARCHING: StepCopy = {
  description: "We're still looking. Reject anyone who isn't a fit, and we'll learn from it.",
  heading: YOUR_LEADS,
};

interface OnboardingLeadsProps {
  onChanged: (lead: LeadDetailsDto) => void;
  organizationId: string;
  preview: LeadPreviewDto;
}

function OnboardingLeads({ onChanged, organizationId, preview }: Readonly<OnboardingLeadsProps>) {
  const { leads, status } = preview;
  const lines = previewLines(preview);

  if (leads.length === 0) {
    return status === "searching" ? <OnboardingChecklist lines={lines} /> : null;
  }

  const running = lines.find(({ state }) => state === "active");

  return (
    <div className="flex flex-col">
      <ul className="-my-4 flex flex-col divide-y divide-border">
        {leads.map((lead) => (
          <PreviewLeadRow
            key={lead.id}
            lead={lead}
            onChanged={onChanged}
            organizationId={organizationId}
          />
        ))}
      </ul>
      {status !== "searching" || running === undefined ? null : (
        <div className="mt-4 flex items-center gap-3 border-t border-border pt-4">
          <LoadingRing size="sm" />
          <Text className="font-medium">{running.label}</Text>
          {running.detail === undefined ? null : (
            <Text className="ml-auto whitespace-nowrap text-fg-soft tabular-nums">
              {running.detail}
            </Text>
          )}
        </div>
      )}
    </div>
  );
}

interface OnboardingLeadsActionsProps {
  isStarting: boolean;
  onBack: (() => void) | null;
  onContinue: () => void;
  onRetry: () => void;
  outcome: PreviewOutcome | null;
  retryAt: string | null;
}

function OnboardingLeadsActions({
  isStarting,
  onBack,
  onContinue,
  onRetry,
  outcome,
  retryAt,
}: Readonly<OnboardingLeadsActionsProps>) {
  const isTooEarly = useBeforeDeadline(retryAt);
  const isOver = outcome !== null && outcome !== "searching";

  return (
    <div className="flex flex-col gap-2">
      <Button
        className="w-full"
        color={isOver ? "primary" : "neutral"}
        onClick={onContinue}
        size="lg"
        variant={isOver ? "solid" : "outline"}
      >
        Continue to payment
      </Button>
      {outcome === "none" && onBack !== null ? (
        <Button className="w-full" color="neutral" onClick={onBack} size="lg" variant="outline">
          Change who we look for
        </Button>
      ) : null}
      {retryAt === null || isTooEarly ? null : (
        <Button
          className="w-full"
          color="neutral"
          disabled={isStarting}
          onClick={onRetry}
          size="lg"
          variant="outline"
        >
          {isStarting ? "Starting…" : "Try again"}
        </Button>
      )}
    </div>
  );
}

export function OnboardingLeadsStep({
  isStarting,
  onBack,
  onContinue,
  onRetry,
  organizationId,
  progress,
}: Readonly<OnboardingLeadsStepProps>) {
  const queryClient = useQueryClient();
  const { data: preview, isError, refetch } = useLeadPreview(organizationId);

  useOnboardingStepViewed("leads", organizationId);

  const outcome = preview === undefined ? null : previewOutcomeOf(preview);
  const hasLeads = preview != null && preview.leads.length > 0;
  const isOver = outcome !== null && outcome !== "searching";
  const { description, heading } =
    outcome === "searching" && hasLeads ? STILL_SEARCHING : COPY[outcome ?? "found"];

  const handleChanged = (lead: LeadDetailsDto) => {
    queryClient.setQueryData<LeadPreviewDto | null>(
      queryKeys.leadPreview(organizationId),
      (current) => (current ? withDecision(current, lead) : current),
    );
  };

  return (
    <OnboardingStepShell
      back={onBack === null || outcome === "none" ? undefined : { label: "Back", onClick: onBack }}
      description={<span role="status">{description}</span>}
      heading={heading}
      progress={progress}
      wide
    >
      <div className="flex flex-col gap-6">
        {preview === undefined ? (
          isError ? (
            <LoadErrorRetry message="We couldn't load your leads." onRetry={() => void refetch()} />
          ) : (
            <OnboardingStepLoader label="Loading your leads…" />
          )
        ) : preview === null || (isOver && !hasLeads) ? null : (
          <OnboardingLeads
            onChanged={handleChanged}
            organizationId={organizationId}
            preview={preview}
          />
        )}

        <OnboardingLeadsActions
          isStarting={isStarting}
          onBack={onBack}
          onContinue={onContinue}
          onRetry={onRetry}
          outcome={outcome}
          retryAt={preview?.retryAt ?? null}
        />
      </div>
    </OnboardingStepShell>
  );
}

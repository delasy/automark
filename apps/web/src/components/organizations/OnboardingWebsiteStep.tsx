"use client";

import type { ProductDto } from "@huglead/shared/dtos";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { OnboardingStart } from "../../hooks/useOnboardingStart";
import { useOnboardingStepViewed } from "../../hooks/useOnboardingStepViewed";
import { websiteHost } from "../../lib/company-profile-form";
import type { OnboardingProgressState } from "../../lib/onboarding-progress";
import { isReadingWebsite } from "../../lib/onboarding-steps";
import { OnboardingAgentPanel } from "./OnboardingAgentPanel";
import { OnboardingAnalyzing } from "./OnboardingAnalyzing";
import { OnboardingStepShell, type OnboardingStepBack } from "./OnboardingStepShell";
import { OnboardingWebsiteForm } from "./OnboardingWebsiteForm";

const AGENT_HEADING = "Hand the setup to your AI agent";
const AGENT_DESCRIPTION =
  "It asks you what it needs, fills in the next steps and shows you your first leads.";

interface OnboardingWebsiteStepProps {
  back?: OnboardingStepBack;
  description: ReactNode;
  heading: string;
  onContinue?: () => void;
  organizationId: string | null;
  product: ProductDto | null;
  progress: OnboardingProgressState | null;
  start: OnboardingStart;
}

export function OnboardingWebsiteStep({
  back,
  description,
  heading,
  onContinue,
  organizationId,
  product,
  progress,
  start,
}: Readonly<OnboardingWebsiteStepProps>) {
  const savedWebsite = product?.website ?? "";
  const requestedWebsite = start.website ?? "";
  const [text, setText] = useState(
    start.refusal === null ? savedWebsite || requestedWebsite : requestedWebsite || savedWebsite,
  );
  const [isHandedOver, setIsHandedOver] = useState(start.handedOver);
  const isBuilding = isReadingWebsite(product);
  const wasBuilding = useRef(isBuilding);
  const isAnalyzing = isBuilding || start.analyzing;
  const isAgentPanelOpen = isHandedOver && !isAnalyzing;

  useOnboardingStepViewed("website", organizationId);

  useEffect(() => {
    if (wasBuilding.current && !isBuilding && !start.filledIn) {
      onContinue?.();
    }

    wasBuilding.current = isBuilding;
  }, [isBuilding, onContinue, start.filledIn]);

  const handleHandOver = () => {
    if (organizationId === null) {
      start.handOver();
    } else {
      setIsHandedOver(true);
    }
  };

  return (
    <OnboardingStepShell
      back={back}
      description={isAgentPanelOpen ? AGENT_DESCRIPTION : description}
      heading={isAgentPanelOpen ? AGENT_HEADING : heading}
      progress={progress}
    >
      {isAnalyzing ? (
        <OnboardingAnalyzing
          disabled={start.pending}
          onFillIn={() => start.fillIn()}
          website={isBuilding && savedWebsite !== "" ? websiteHost(savedWebsite) : text.trim()}
        />
      ) : isAgentPanelOpen ? (
        <OnboardingAgentPanel
          onClose={() => setIsHandedOver(false)}
          organizationId={organizationId}
        />
      ) : (
        <OnboardingWebsiteForm
          onContinue={onContinue}
          onHandOver={handleHandOver}
          onTextChange={setText}
          product={product}
          start={start}
          text={text}
        />
      )}
    </OnboardingStepShell>
  );
}

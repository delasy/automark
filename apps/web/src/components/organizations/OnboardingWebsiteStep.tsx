"use client";

import { productLimits } from "@huglead/shared/constants";
import type { ProductDto } from "@huglead/shared/dtos";
import { Button, Input, LabeledField, Text } from "@huglead/ui";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { OnboardingStart } from "../../hooks/useOnboardingStart";
import { useOnboardingStepViewed } from "../../hooks/useOnboardingStepViewed";
import { websiteHost } from "../../lib/company-profile-form";
import type { OnboardingProgressState } from "../../lib/onboarding-progress";
import { refusalHelp } from "../../lib/onboarding-refusal";
import { Note } from "../Note";
import { OnboardingAnalyzing } from "./OnboardingAnalyzing";
import { OnboardingStepShell, type OnboardingStepBack } from "./OnboardingStepShell";

const WEBSITE_ID = "onboarding-website";
const WEBSITE_ERROR_ID = "onboarding-website-error";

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
  const [text, setText] = useState(start.website ?? savedWebsite);
  const [isMissing, setIsMissing] = useState(false);
  const isBuilding = product?.status === "building";
  const wasBuilding = useRef(isBuilding);
  const website = text.trim();
  const hasProfile = product !== null && product.description !== null;
  const isUnchanged = hasProfile && website !== "" && website === savedWebsite;
  const help = start.refusal === null ? null : refusalHelp[start.refusal];

  useOnboardingStepViewed("website", organizationId);

  useEffect(() => {
    if (wasBuilding.current && !isBuilding && !start.filledIn) {
      onContinue?.();
    }

    wasBuilding.current = isBuilding;
  }, [isBuilding, onContinue, start.filledIn]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (website === "") {
      setIsMissing(true);
    } else if (isUnchanged) {
      onContinue?.();
    } else {
      start.analyze(website);
    }
  };

  return (
    <OnboardingStepShell
      back={back}
      description={description}
      heading={heading}
      progress={progress}
    >
      {isBuilding || start.analyzing ? (
        <OnboardingAnalyzing
          disabled={start.pending}
          onFillIn={() => start.fillIn()}
          website={isBuilding && savedWebsite !== "" ? websiteHost(savedWebsite) : website}
        />
      ) : (
        <form className="flex flex-col gap-4" noValidate onSubmit={handleSubmit}>
          {help === null ? null : (
            <Note
              action={
                help.offersForm ? (
                  <Button
                    className="max-sm:w-full"
                    color="neutral"
                    disabled={start.pending}
                    onClick={() => start.fillIn(help.keepsWebsite ? website || null : null)}
                    size="sm"
                    variant="outline"
                  >
                    Fill it in
                  </Button>
                ) : undefined
              }
              className="max-sm:flex-wrap max-sm:items-start"
              role="alert"
              tone="warning"
            >
              {help.message}
            </Note>
          )}

          <LabeledField
            error={isMissing ? "Enter your website first" : undefined}
            errorId={WEBSITE_ERROR_ID}
            htmlFor={WEBSITE_ID}
            label="Website"
          >
            <Input
              aria-describedby={isMissing ? WEBSITE_ERROR_ID : undefined}
              autoCapitalize="none"
              autoComplete="url"
              id={WEBSITE_ID}
              inputMode="url"
              maxLength={productLimits.website.MAX_LENGTH}
              onChange={(event) => {
                setText(event.target.value);
                setIsMissing(false);
              }}
              placeholder="yourcompany.com"
              size="lg"
              spellCheck={false}
              type="text"
              value={text}
            />
          </LabeledField>

          {hasProfile && website !== "" && !isUnchanged ? (
            <Text className="text-dense/4.5 text-fg-muted">
              Analyzing another website replaces your company profile.
            </Text>
          ) : null}

          <div className="mt-1.5 flex flex-col gap-2">
            <Button className="w-full" disabled={start.pending} size="lg" type="submit">
              {isUnchanged ? "Continue" : "Analyze"}
            </Button>
            <Button
              className="w-full"
              color="neutral"
              disabled={start.pending}
              onClick={() => start.fillIn(null)}
              size="lg"
              variant="plain"
            >
              I don't have a website
            </Button>
          </div>
        </form>
      )}
    </OnboardingStepShell>
  );
}

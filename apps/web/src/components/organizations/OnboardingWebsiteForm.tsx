"use client";

import { productLimits } from "@huglead/shared/constants";
import type { ProductDto } from "@huglead/shared/dtos";
import { Button, Input, LabeledField, Text } from "@huglead/ui";
import { useState, type FormEvent } from "react";
import type { OnboardingStart } from "../../hooks/useOnboardingStart";
import { hasPreview } from "../../lib/onboarding-steps";
import { websiteIssueOf } from "../../lib/website-issue";
import { OnboardingWebsiteIssue } from "./OnboardingWebsiteIssue";

const WEBSITE_ID = "onboarding-website";
const WEBSITE_ERROR_ID = "onboarding-website-error";

interface OnboardingWebsiteFormProps {
  onContinue?: () => void;
  onHandOver: () => void;
  onTextChange: (text: string) => void;
  product: ProductDto | null;
  start: OnboardingStart;
  text: string;
}

export function OnboardingWebsiteForm({
  onContinue,
  onHandOver,
  onTextChange,
  product,
  start,
  text,
}: Readonly<OnboardingWebsiteFormProps>) {
  const [isMissing, setIsMissing] = useState(false);
  const website = text.trim();
  const hasProfile = product !== null && product.description !== null;
  const issue = websiteIssueOf(start.refusal, product);
  const isFixed = hasPreview(product);
  const isUnchanged = isFixed || (hasProfile && website !== "" && website === product.website);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (isUnchanged) {
      onContinue?.();
    } else if (website === "") {
      setIsMissing(true);
    } else {
      start.analyze(website);
    }
  };

  return (
    <form className="flex flex-col gap-4" noValidate onSubmit={handleSubmit}>
      {issue === null ? null : (
        <OnboardingWebsiteIssue
          disabled={start.pending}
          issue={issue}
          onFillIn={start.fillIn}
          website={website}
        />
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
          disabled={isFixed}
          id={WEBSITE_ID}
          inputMode="url"
          maxLength={productLimits.website.MAX_LENGTH}
          onChange={(event) => {
            onTextChange(event.target.value);
            setIsMissing(false);
          }}
          placeholder={isFixed ? "No website" : "yourcompany.com"}
          size="lg"
          spellCheck={false}
          type="text"
          value={text}
        />
      </LabeledField>

      {isFixed || (hasProfile && website !== "" && !isUnchanged) ? (
        <Text className="text-dense/4.5 text-fg-muted">
          {isFixed
            ? "The website can't be changed once we've looked for leads."
            : "Analyzing another website replaces your company profile."}
        </Text>
      ) : null}

      <div className="mt-1.5 flex flex-col gap-2">
        <Button className="w-full" disabled={start.pending} size="lg" type="submit">
          {isUnchanged ? "Continue" : "Analyze"}
        </Button>
        {isFixed ? null : (
          <>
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
            <Button
              className="w-full"
              color="neutral"
              disabled={start.pending}
              onClick={onHandOver}
              size="lg"
              variant="plain"
            >
              Let your AI agent do it
            </Button>
          </>
        )}
      </div>
    </form>
  );
}

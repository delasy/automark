"use client";

import { time } from "@huglead/shared/constants";
import { Button, Text } from "@huglead/ui";
import { useState } from "react";
import { useBeforeDeadline } from "../../hooks/useBeforeDeadline";
import { OnboardingStepLoader } from "./OnboardingStepLoader";

const SLOW_AFTER_MS = 30 * time.ONE_SECOND;

interface OnboardingAnalyzingProps {
  disabled: boolean;
  onFillIn: () => void;
  website: string;
}

export function OnboardingAnalyzing({
  disabled,
  onFillIn,
  website,
}: Readonly<OnboardingAnalyzingProps>) {
  const [startedAt] = useState(() => new Date().toISOString());
  const isOnTime = useBeforeDeadline(startedAt, SLOW_AFTER_MS);

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="flex flex-col items-center text-center wrap-anywhere" role="status">
        <OnboardingStepLoader label={`Analyzing ${website}…`} />
        <Text className="text-pretty text-fg-muted">
          {isOnTime
            ? "We read your website and write your company profile."
            : "This is taking longer than usual. You can keep waiting, or fill it in yourself."}
        </Text>
      </div>
      <Button color="neutral" disabled={disabled} onClick={onFillIn} variant="outline">
        Fill it in yourself
      </Button>
    </div>
  );
}

"use client";

import { time } from "@huglead/shared/constants";
import type { ProductDto } from "@huglead/shared/dtos";
import { Button } from "@huglead/ui";
import { useState } from "react";
import { useBeforeDeadline } from "../../hooks/useBeforeDeadline";
import { useKeepFocus } from "../../hooks/useKeepFocus";
import { useOnboardingCustomer } from "../../hooks/useOnboardingCustomer";
import { useOnboardingStepViewed } from "../../hooks/useOnboardingStepViewed";
import { customerLines, customerProblemText } from "../../lib/customer-progress";
import { Note } from "../Note";
import { OnboardingChecklist } from "./OnboardingChecklist";
import { OnboardingStepShell } from "./OnboardingStepShell";

const SLOW_AFTER_MS = 30 * time.ONE_SECOND;

interface OnboardingCustomerStepProps {
  isAskedFor: boolean;
  onBack: () => void;
  onFillIn: () => void;
  organizationId: string;
  product: ProductDto | null;
}

export function OnboardingCustomerStep({
  isAskedFor,
  onBack,
  onFillIn,
  organizationId,
  product,
}: Readonly<OnboardingCustomerStepProps>) {
  const { fillInYourself, isChoosing, problem, retry } = useOnboardingCustomer({
    isAskedFor,
    onFillIn,
    organizationId,
    product,
  });
  const [startedAt, setStartedAt] = useState(() => new Date().toISOString());
  const isOnTime = useBeforeDeadline(startedAt, SLOW_AFTER_MS);
  const { keepFocus, ref } = useKeepFocus<HTMLDivElement>();
  const isSecondary = problem === null || problem === "failed";

  useOnboardingStepViewed("customer", organizationId, { isLeaving: isChoosing });

  const handleRetry = () => {
    keepFocus();
    setStartedAt(new Date().toISOString());
    retry();
  };

  return (
    <OnboardingStepShell
      back={{ label: "Back", onClick: onBack }}
      description={
        <span role="status">
          {problem === null && !isOnTime
            ? "This is taking longer than usual. You can keep waiting, or fill it in yourself."
            : "We turn your company profile into who to look for. You check it next."}
        </span>
      }
      heading="Working out your ideal customer"
    >
      <div className="flex flex-col gap-6 outline-none" ref={ref} tabIndex={-1}>
        <div aria-live="polite">
          {problem === null ? (
            <OnboardingChecklist lines={customerLines(product)} />
          ) : (
            <Note tone="warning">{customerProblemText[problem]}</Note>
          )}
        </div>

        <div className="flex flex-col gap-2">
          {problem === "failed" ? (
            <Button className="w-full" disabled={isChoosing} onClick={handleRetry} size="lg">
              Try again
            </Button>
          ) : null}
          <Button
            className="w-full"
            color={isSecondary ? "neutral" : "primary"}
            disabled={isChoosing}
            onClick={() => void fillInYourself()}
            size="lg"
            variant={isSecondary ? "outline" : "solid"}
          >
            Fill it in yourself
          </Button>
        </div>
      </div>
    </OnboardingStepShell>
  );
}

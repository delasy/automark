"use client";

import type { ProductDto } from "@huglead/shared/dtos";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { getErrorMessage } from "../lib/api-response";
import { customerProblemOf, type CustomerProblem } from "../lib/customer-progress";
import { useStartCustomer, useStopCustomer } from "./useCustomerJob";
import { useSaveOnboardingStep } from "./useSaveOnboardingStep";

interface UseOnboardingCustomerOptions {
  isAskedFor: boolean;
  onFillIn: () => void;
  organizationId: string;
  product: ProductDto | null;
}

export interface OnboardingCustomer {
  fillInYourself: () => Promise<void>;
  isChoosing: boolean;
  problem: CustomerProblem | null;
  retry: () => void;
}

export function useOnboardingCustomer({
  isAskedFor,
  onFillIn,
  organizationId,
  product,
}: UseOnboardingCustomerOptions): OnboardingCustomer {
  const isBuilding = product?.status === "building";
  const [startsItself] = useState(isAskedFor && !isBuilding);
  const [shownWhenLeft, setShownWhenLeft] = useState<Pick<OnboardingCustomer, "problem"> | null>(
    null,
  );
  const hasStarted = useRef(!startsItself);
  const { data: answer, isIdle, isPending, mutate: start } = useStartCustomer(organizationId);
  const { mutateAsync: stop } = useStopCustomer(organizationId);
  const { mutateAsync: saveStep } = useSaveOnboardingStep();
  const isRunning = isBuilding || isPending || (isIdle && startsItself);
  const problem = isRunning ? null : customerProblemOf(answer);

  useEffect(() => {
    if (!hasStarted.current) {
      hasStarted.current = true;
      start();
    }
  }, [start]);

  const fillInYourself = async () => {
    setShownWhenLeft({ problem });

    try {
      await stop();
      await saveStep({ organizationId, step: "titles" });
      onFillIn();
    } catch (err) {
      setShownWhenLeft(null);
      toast.error(getErrorMessage(err, "Something went wrong. Please try again."));
    }
  };

  return {
    fillInYourself,
    isChoosing: shownWhenLeft !== null,
    problem: shownWhenLeft === null ? problem : shownWhenLeft.problem,
    retry: start,
  };
}

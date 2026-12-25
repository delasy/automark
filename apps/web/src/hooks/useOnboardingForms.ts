"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { queryKeys } from "@huglead/shared/constants";
import type { ProductDto } from "@huglead/shared/dtos";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { useForm, useFormState, type UseFormReturn } from "react-hook-form";
import {
  CompanyGoalsFormSchema,
  toCompanyGoalsFormValues,
  type CompanyGoals,
  type CompanyGoalsFormValues,
} from "../lib/company-goals-form";
import {
  CompanyProfileFormSchema,
  toCompanyProfileFormValues,
  type CompanyProfile,
  type CompanyProfileFormValues,
} from "../lib/company-profile-form";
import { isReadingWebsite } from "../lib/onboarding-steps";

const KEEP_EDITS = { keepDirtyValues: true, keepErrors: true } as const;
const DROP_EDITS = { keepDirtyValues: false, keepErrors: false } as const;

interface UseOnboardingFormsOptions {
  organizationId: string;
  product: ProductDto | null;
}

interface OnboardingForm<Values extends object, Saved> {
  form: UseFormReturn<Values, unknown, Saved>;
  isEdited: boolean;
  takeSaved: () => void;
}

export interface OnboardingForms {
  goals: OnboardingForm<CompanyGoalsFormValues, CompanyGoals>;
  profile: OnboardingForm<CompanyProfileFormValues, CompanyProfile>;
}

export function useOnboardingForms({
  organizationId,
  product,
}: UseOnboardingFormsOptions): OnboardingForms {
  const queryClient = useQueryClient();
  const isReplaced = isReadingWebsite(product);

  const profile = useForm<CompanyProfileFormValues, unknown, CompanyProfile>({
    resetOptions: KEEP_EDITS,
    resolver: zodResolver(CompanyProfileFormSchema),
    values: useMemo(() => toCompanyProfileFormValues(product), [product]),
  });
  const goals = useForm<CompanyGoalsFormValues, unknown, CompanyGoals>({
    resetOptions: KEEP_EDITS,
    resolver: zodResolver(CompanyGoalsFormSchema),
    values: useMemo(() => toCompanyGoalsFormValues(product), [product]),
  });
  const { dirtyFields: profileEdits } = useFormState({ control: profile.control });
  const { dirtyFields: goalsEdits } = useFormState({ control: goals.control });
  const { reset: resetProfile } = profile;
  const { reset: resetGoals } = goals;

  useEffect(() => {
    if (isReplaced) {
      resetProfile(toCompanyProfileFormValues(product), DROP_EDITS);
      resetGoals(toCompanyGoalsFormValues(product), DROP_EDITS);
    }
  }, [isReplaced, product, resetGoals, resetProfile]);

  const savedProduct = () =>
    queryClient.getQueryData<ProductDto | null>(queryKeys.organizationProduct(organizationId)) ??
    null;

  return {
    goals: {
      form: goals,
      isEdited: Object.keys(goalsEdits).length > 0,
      takeSaved: () => resetGoals(toCompanyGoalsFormValues(savedProduct()), DROP_EDITS),
    },
    profile: {
      form: profile,
      isEdited: Object.keys(profileEdits).length > 0,
      takeSaved: () => resetProfile(toCompanyProfileFormValues(savedProduct()), DROP_EDITS),
    },
  };
}

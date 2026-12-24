"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  analyticsEvents,
  type AnalyticsSignupFailureReason,
  type SignupStep,
} from "@huglead/shared/constants";
import { useCallback, useEffect, useState, type RefObject } from "react";
import { useForm } from "react-hook-form";
import * as z from "zod";
import { captureAnalyticsEvent, identifyAnalyticsUser } from "../lib/analytics";
import { signUp } from "../lib/auth-client";
import { useAuthRedirect } from "./useAuthRedirect";
import { useResendVerification, type UseResendVerificationResult } from "./useResendVerification";
import type { TurnstileFailure, TurnstileHandle } from "./useTurnstile";
import { TURNSTILE_ERROR, useTurnstileToken } from "./useTurnstileToken";
import { useSetVisitorSession } from "./useVisitorSession";

export const SIGNUP_GENERIC_ERROR = "Couldn't create your account, try again.";
export const SIGNUP_EMAIL_TAKEN_ERROR = "This email is already registered, log in instead.";

const EMAIL_TAKEN_CODE = "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL";

interface SignUpError {
  code?: string | undefined;
}

function isEmailTakenError(error: SignUpError): boolean {
  return error.code === EMAIL_TAKEN_CODE;
}

function signUpErrorMessage(error: SignUpError): string {
  return isEmailTakenError(error) ? SIGNUP_EMAIL_TAKEN_ERROR : SIGNUP_GENERIC_ERROR;
}

function verificationCallbackUrl(redirectTo: string): string {
  return `${window.location.origin}${redirectTo}`;
}

const SignupSchema = z.object({
  email: z.email("Enter a valid email"),
  name: z.string().trim().min(1, "Enter your name"),
  password: z.string().min(8, "At least 8 characters"),
  terms: z.boolean(),
});

type SignupValues = z.infer<typeof SignupSchema>;

const DEFAULT_VALUES: SignupValues = { email: "", name: "", password: "", terms: false };

interface UseSignupFlowResult {
  acceptedTerms: boolean;
  chooseEmail: () => void;
  email: string;
  emailLocked: boolean;
  error: string | null;
  form: ReturnType<typeof useForm<SignupValues>>;
  goBack: (to: SignupStep) => void;
  isSubmitting: boolean;
  onTurnstileError: (failure: TurnstileFailure) => void;
  onTurnstileToken: (token: string) => void;
  redirectTo: string;
  resendVerification: UseResendVerificationResult;
  returnPath: string | null;
  step: SignupStep;
  submitEmailStep: () => void;
  submitProfileStep: () => void;
  submitSignup: () => void;
  trackGoogleChosen: () => void;
  turnstileRef: RefObject<TurnstileHandle | null>;
  turnstileToken: string | null;
}

export function useSignupFlow(): UseSignupFlowResult {
  const { prefillEmail, redirectTo, returnPath } = useAuthRedirect();
  const setVisitorSession = useSetVisitorSession();
  const invited = prefillEmail !== null;
  const [step, setStep] = useState<SignupStep>(invited ? "profile" : "choice");
  const [isSubmitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const {
    clearToken,
    onTurnstileError,
    onTurnstileToken,
    renewToken,
    turnstileRef,
    turnstileToken,
  } = useTurnstileToken({ setError });

  useEffect(() => {
    captureAnalyticsEvent(analyticsEvents.signupStepViewed, { invited, step });
  }, [invited, step]);

  const captureFailure = useCallback(
    (reason: AnalyticsSignupFailureReason) => {
      captureAnalyticsEvent(analyticsEvents.signupFailed, { invited, reason });
    },
    [invited],
  );

  const handleTurnstileError = useCallback(
    (failure: TurnstileFailure) => {
      onTurnstileError(failure);
      captureFailure("turnstile");
    },
    [captureFailure, onTurnstileError],
  );

  const form = useForm<SignupValues>({
    resolver: zodResolver(SignupSchema),
    mode: "onSubmit",
    defaultValues: { ...DEFAULT_VALUES, email: prefillEmail ?? "" },
  });

  const email = form.watch("email");

  const getVerifiedRedirectUrl = useCallback(
    () => verificationCallbackUrl(redirectTo),
    [redirectTo],
  );

  const resendVerification = useResendVerification({ email, getVerifiedRedirectUrl });

  const goBack = useCallback((to: SignupStep) => {
    setError(null);
    setStep(to);
  }, []);

  const chooseEmail = useCallback(() => {
    captureAnalyticsEvent(analyticsEvents.signupMethodSelected, { invited, method: "email" });
    goBack("email");
  }, [goBack, invited]);

  const trackGoogleChosen = useCallback(() => {
    captureAnalyticsEvent(analyticsEvents.signupMethodSelected, { invited, method: "google" });
  }, [invited]);

  const submitEmailStep = useCallback(async () => {
    const valid = await form.trigger("email");

    if (valid) {
      setError(null);
      setStep("profile");
    }
  }, [form]);

  const submitProfileStep = useCallback(async () => {
    const valid = await form.trigger(["name", "password"]);

    if (valid) {
      setError(null);
      setStep("review");
    }
  }, [form]);

  const submitSignup = form.handleSubmit(async (values) => {
    if (turnstileToken === null) {
      setError(TURNSTILE_ERROR);
      captureFailure("turnstile");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const { data, error: signUpError } = await signUp.email({
        email: values.email,
        name: values.name,
        password: values.password,
        callbackURL: verificationCallbackUrl(redirectTo),
        fetchOptions: {
          headers: { "x-captcha-response": turnstileToken },
        },
      });

      if (signUpError) {
        renewToken();
        setError(signUpErrorMessage(signUpError));
        captureFailure(isEmailTakenError(signUpError) ? "email_taken" : "generic");
        return;
      }

      captureAnalyticsEvent(analyticsEvents.signupCompleted, { invited, method: "email" });
      identifyAnalyticsUser({ email: data.user.email, id: data.user.id, name: data.user.name });
      setVisitorSession(data.user.id);
    } catch (err) {
      renewToken();
      setError(SIGNUP_GENERIC_ERROR);
      throw err;
    } finally {
      setSubmitting(false);
    }

    clearToken();
    setStep("success");
  });

  return {
    acceptedTerms: form.watch("terms"),
    chooseEmail,
    email,
    emailLocked: invited,
    error,
    form,
    goBack,
    isSubmitting,
    onTurnstileError: handleTurnstileError,
    onTurnstileToken,
    redirectTo,
    resendVerification,
    returnPath,
    step,
    submitEmailStep,
    submitProfileStep,
    submitSignup,
    trackGoogleChosen,
    turnstileRef,
    turnstileToken,
  };
}

"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { routes } from "@huglead/shared/constants";
import { withReturnPath } from "@huglead/shared/utils";
import { useEffect, useState, type RefObject } from "react";
import { useForm } from "react-hook-form";
import * as z from "zod";
import { requestPasswordReset } from "../lib/auth-client";
import { popForgotPasswordEmail } from "../lib/forgot-password-email";
import { currentReturnPath } from "../lib/return-path";
import type { TurnstileHandle } from "./useTurnstile";
import { TURNSTILE_ERROR, useTurnstileToken } from "./useTurnstileToken";

const RESET_LINK_ERROR = "Couldn't send the reset link, try again.";

const ForgotPasswordSchema = z.object({
  email: z.email("Enter a valid email"),
});

type ForgotPasswordValues = z.infer<typeof ForgotPasswordSchema>;

const DEFAULT_VALUES: ForgotPasswordValues = { email: "" };

interface UseForgotPasswordResult {
  email: string;
  error: string | null;
  form: ReturnType<typeof useForm<ForgotPasswordValues>>;
  isSubmitting: boolean;
  onTurnstileError: () => void;
  onTurnstileToken: (token: string) => void;
  sent: boolean;
  submit: () => void;
  turnstileRef: RefObject<TurnstileHandle | null>;
  turnstileToken: string | null;
}

function resetRedirectUrl(returnPath: string | null): string {
  return `${window.location.origin}${withReturnPath(routes.resetPassword, returnPath)}`;
}

export function useForgotPassword(): UseForgotPasswordResult {
  const [sent, setSent] = useState(false);
  const [isSubmitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { onTurnstileError, onTurnstileToken, renewToken, turnstileRef, turnstileToken } =
    useTurnstileToken({ setError });

  const form = useForm<ForgotPasswordValues>({
    resolver: zodResolver(ForgotPasswordSchema),
    mode: "onSubmit",
    defaultValues: DEFAULT_VALUES,
  });

  useEffect(() => {
    const stashed = popForgotPasswordEmail();

    if (stashed.length > 0) {
      form.setValue("email", stashed);
    }
  }, [form]);

  const submit = form.handleSubmit(async (values) => {
    if (turnstileToken === null) {
      setError(TURNSTILE_ERROR);
      return;
    }

    const submittedReturnPath = currentReturnPath();

    const failToSend = () => {
      renewToken();
      setError(RESET_LINK_ERROR);
    };

    setSubmitting(true);
    setError(null);

    try {
      const { error: resetError } = await requestPasswordReset({
        email: values.email,
        redirectTo: resetRedirectUrl(submittedReturnPath),
        fetchOptions: {
          headers: { "x-captcha-response": turnstileToken },
        },
      });

      // An unknown email gets the same success answer, so a refusal says nothing about accounts.
      if (resetError) {
        failToSend();
        return;
      }
    } catch (err) {
      failToSend();
      throw err;
    } finally {
      setSubmitting(false);
    }

    setSent(true);
  });

  return {
    email: form.watch("email"),
    error,
    form,
    isSubmitting,
    onTurnstileError,
    onTurnstileToken,
    sent,
    submit,
    turnstileRef,
    turnstileToken,
  };
}

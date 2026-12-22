"use client";

import { routes } from "@automark/shared/constants";
import { withReturnPath } from "@automark/shared/utils";
import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import * as z from "zod";
import { requestPasswordReset } from "../lib/auth-client";
import { popForgotPasswordEmail } from "../lib/forgot-password-email";
import { currentReturnPath } from "../lib/return-path";
import { TURNSTILE_ERROR, useTurnstileToken } from "./useTurnstileToken";

const ForgotPasswordSchema = z.object({
  email: z.email("enter a valid email"),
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
  turnstileToken: string | null;
}

function resetRedirectUrl(returnPath: string | null): string {
  return `${window.location.origin}${withReturnPath(routes.resetPassword, returnPath)}`;
}

export function useForgotPassword(): UseForgotPasswordResult {
  const [sent, setSent] = useState(false);
  const [isSubmitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { onTurnstileError, onTurnstileToken, turnstileToken } = useTurnstileToken({ setError });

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

    setSubmitting(true);
    setError(null);

    try {
      await requestPasswordReset({
        email: values.email,
        redirectTo: resetRedirectUrl(submittedReturnPath),
        fetchOptions: {
          headers: { "x-captcha-response": turnstileToken },
        },
      });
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
    turnstileToken,
  };
}

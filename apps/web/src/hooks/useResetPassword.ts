"use client";

import { ResetPasswordBodySchema, type ResetPasswordBody } from "@automark/shared/validators";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { resetPassword } from "../lib/auth-client";

export const RESET_GENERIC_ERROR = "couldn't reset your password, try again.";

const DEFAULT_VALUES: ResetPasswordBody = { confirm: "", password: "" };

interface UseResetPasswordArgs {
  token: string | null;
}

interface UseResetPasswordResult {
  done: boolean;
  error: string | null;
  form: ReturnType<typeof useForm<ResetPasswordBody>>;
  hasToken: boolean;
  isSubmitting: boolean;
  submit: () => void;
}

export function useResetPassword({ token }: UseResetPasswordArgs): UseResetPasswordResult {
  const [done, setDone] = useState(false);
  const [isSubmitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const form = useForm<ResetPasswordBody>({
    resolver: zodResolver(ResetPasswordBodySchema),
    mode: "onSubmit",
    defaultValues: DEFAULT_VALUES,
  });

  const hasToken = token !== null && token.length > 0;

  const submit = form.handleSubmit(async (values) => {
    if (!hasToken || token === null) {
      setError(RESET_GENERIC_ERROR);
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const { error: resetError } = await resetPassword({
        newPassword: values.password,
        token,
      });

      if (resetError) {
        setError(RESET_GENERIC_ERROR);
        return;
      }
    } finally {
      setSubmitting(false);
    }

    setDone(true);
  });

  return { done, error, form, hasToken, isSubmitting, submit };
}

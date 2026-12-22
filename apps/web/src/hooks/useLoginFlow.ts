"use client";

import { routes } from "@automark/shared/constants";
import { withReturnPath } from "@automark/shared/utils";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { useForm } from "react-hook-form";
import * as z from "zod";
import { signIn } from "../lib/auth-client";
import { reportError } from "../lib/error-reporting";
import { useAuthRedirect } from "./useAuthRedirect";
import { useLoginMethod } from "./useLoginMethod";
import { useSetVisitorSession } from "./useVisitorSession";

export type LoginStep = "choice" | "email" | "password";

export const GENERIC_LOGIN_ERROR = "email or password are incorrect.";
export const LOGIN_METHOD_ERROR = "couldn't check your account, try again.";
export const NO_ACCOUNT_ERROR = "no account found for this email, sign up instead.";

const LoginSchema = z.object({
  email: z.email("enter a valid email"),
  password: z.string().min(8, "at least 8 characters"),
});

type LoginValues = z.infer<typeof LoginSchema>;

const DEFAULT_VALUES: LoginValues = { email: "", password: "" };

interface UseLoginFlowResult {
  editEmail: () => void;
  email: string;
  emailLocked: boolean;
  error: string | null;
  form: ReturnType<typeof useForm<LoginValues>>;
  goToChoice: () => void;
  isSubmitting: boolean;
  returnPath: string | null;
  step: LoginStep;
  submitEmailStep: () => void;
  submitLogin: () => void;
}

export function useLoginFlow(): UseLoginFlowResult {
  const router = useRouter();
  const { prefillEmail, redirectTo, returnPath } = useAuthRedirect();
  const loginMethod = useLoginMethod();
  const setVisitorSession = useSetVisitorSession();
  const [step, setStep] = useState<LoginStep>(prefillEmail !== null ? "password" : "choice");
  const [isSubmitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const form = useForm<LoginValues>({
    resolver: zodResolver(LoginSchema),
    mode: "onSubmit",
    defaultValues: { ...DEFAULT_VALUES, email: prefillEmail ?? "" },
  });

  const goToChoice = useCallback(() => {
    setError(null);
    setStep("choice");
  }, []);

  const editEmail = useCallback(() => {
    setError(null);
    setStep("email");
  }, []);

  const submitEmailStep = useCallback(async () => {
    const valid = await form.trigger("email");

    if (!valid) {
      return;
    }

    setError(null);
    setSubmitting(true);

    try {
      const method = await loginMethod.mutateAsync({
        email: form.getValues("email"),
        returnPath,
      });

      if (method === "password") {
        setStep("password");
        return;
      }

      if (method === "no_account") {
        setError(NO_ACCOUNT_ERROR);
        return;
      }

      router.push(withReturnPath(routes.loginLinkSent, returnPath));
    } catch (err) {
      reportError(err, { extra: { stage: "login-method-resolve" } });
      setError(LOGIN_METHOD_ERROR);
    } finally {
      setSubmitting(false);
    }
  }, [form, loginMethod, returnPath, router]);

  const submitLogin = form.handleSubmit(async (values) => {
    setSubmitting(true);
    setError(null);

    try {
      const { data, error: signInError } = await signIn.email({
        email: values.email,
        password: values.password,
      });

      if (signInError) {
        setError(GENERIC_LOGIN_ERROR);
        return;
      }

      setVisitorSession(data.user.id);
    } finally {
      setSubmitting(false);
    }

    router.push(redirectTo);
    router.refresh();
  });

  return {
    editEmail,
    email: form.watch("email"),
    emailLocked: prefillEmail !== null,
    error,
    form,
    goToChoice,
    isSubmitting,
    returnPath,
    step,
    submitEmailStep,
    submitLogin,
  };
}

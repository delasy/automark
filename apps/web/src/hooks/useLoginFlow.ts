"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { httpStatus, routes } from "@huglead/shared/constants";
import { withReturnPath } from "@huglead/shared/utils";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { useForm } from "react-hook-form";
import * as z from "zod";
import { ApiError, getErrorMessage, type StatusMessages } from "../lib/api-response";
import { signIn } from "../lib/auth-client";
import { reportError } from "../lib/error-reporting";
import { useAuthRedirect } from "./useAuthRedirect";
import { useLoginMethod } from "./useLoginMethod";
import { useSetVisitorSession } from "./useVisitorSession";

export type LoginStep = "choice" | "email" | "password";

export const GENERIC_LOGIN_ERROR = "Email or password are incorrect.";
export const LOGIN_METHOD_ERROR = "Couldn't check your account, try again.";
export const NO_ACCOUNT_ERROR = "No account found for this email, sign up instead.";

const LOGIN_METHOD_STATUS_MESSAGES: StatusMessages = {
  [httpStatus.TOO_MANY_REQUESTS]: "Too many tries. Wait a few minutes and try again.",
};

const LoginSchema = z.object({
  email: z.email("Enter a valid email"),
  password: z.string().min(8, "At least 8 characters"),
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
      if (!(err instanceof ApiError && err.status === httpStatus.TOO_MANY_REQUESTS)) {
        reportError(err, { extra: { stage: "login-method-resolve" } });
      }

      setError(getErrorMessage(err, LOGIN_METHOD_ERROR, LOGIN_METHOD_STATUS_MESSAGES));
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

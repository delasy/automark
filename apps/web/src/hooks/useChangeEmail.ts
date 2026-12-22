"use client";

import { httpStatus } from "@automark/shared/constants";
import { ChangeEmailBodySchema } from "@automark/shared/validators";
import type { ButtonStatus } from "@automark/ui";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { changeEmail } from "../lib/auth-client";

const CHANGE_EMAIL_FAILED = "Couldn't send the approval email";

const TOO_MANY_ATTEMPTS_MESSAGE = "Too many attempts. Wait a moment and try again.";

interface UseChangeEmailOptions {
  currentEmail: string;
  onSent: (newEmail: string) => void;
}

interface ChangeEmailError {
  message?: string | undefined;
  status: number;
}

function changeEmailErrorMessage(error: ChangeEmailError): string {
  if (error.status === httpStatus.TOO_MANY_REQUESTS) {
    return TOO_MANY_ATTEMPTS_MESSAGE;
  }

  return error.message ?? CHANGE_EMAIL_FAILED;
}

export function useChangeEmail({ currentEmail, onSent }: UseChangeEmailOptions) {
  const [status, setStatus] = useState<ButtonStatus>("idle");

  const form = useForm({
    resolver: zodResolver(ChangeEmailBodySchema),
    mode: "onChange",
    defaultValues: {
      newEmail: "",
    },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    if (values.newEmail === currentEmail.trim().toLowerCase()) {
      form.setError("newEmail", { message: "That's already your email" });
      return;
    }

    setStatus("pending");

    try {
      const { error } = await changeEmail({ newEmail: values.newEmail });

      if (error) {
        setStatus("error");
        toast.error(changeEmailErrorMessage(error));
        return;
      }

      setStatus("success");
      onSent(values.newEmail);
    } catch (err) {
      setStatus("error");
      throw err;
    }
  });

  return { form, isSubmitting: status === "pending", onSubmit, status };
}

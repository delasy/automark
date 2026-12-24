"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ChangePasswordBodySchema } from "@huglead/shared/validators";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { getReadableMessage } from "../lib/api-response";
import { changePassword } from "../lib/auth-client";

const DEFAULT_VALUES = {
  currentPassword: "",
  newPassword: "",
  confirmPassword: "",
};

export function useChangePassword() {
  const [isSubmitting, setSubmitting] = useState(false);

  const form = useForm({
    resolver: zodResolver(ChangePasswordBodySchema),
    mode: "onChange",
    defaultValues: DEFAULT_VALUES,
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setSubmitting(true);

    try {
      const { error } = await changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
        revokeOtherSessions: true,
      });

      if (error) {
        toast.error(getReadableMessage(error.message, "Couldn't update your password"));
        return;
      }

      toast.success("Password updated", {
        description: "Other devices are signed out. Reconnect your assistants.",
      });
      form.reset(DEFAULT_VALUES);
    } finally {
      setSubmitting(false);
    }
  });

  return { form, isSubmitting, onSubmit };
}

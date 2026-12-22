"use client";

import { queryKeys } from "@automark/shared/constants";
import { SetPasswordBodySchema } from "@automark/shared/validators";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { unwrapJson } from "../lib/api-response";
import { reportError } from "../lib/error-reporting";
import { useApiClient } from "../providers/ApiClientProvider";

const DEFAULT_VALUES = {
  newPassword: "",
  confirmPassword: "",
};

export function useSetPassword() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  const [isSubmitting, setSubmitting] = useState(false);

  const form = useForm({
    resolver: zodResolver(SetPasswordBodySchema),
    mode: "onChange",
    defaultValues: DEFAULT_VALUES,
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setSubmitting(true);

    try {
      await unwrapJson(
        () =>
          apiClient.api.account.password.set.$post({
            json: { confirmPassword: values.confirmPassword, newPassword: values.newPassword },
          }),
        "Couldn't set your password, try again.",
      );
    } catch (error) {
      reportError(error, { extra: { stage: "account-set-password" } });

      toast.error(
        error instanceof Error ? error.message : "Couldn't set your password, try again.",
      );
      return;
    } finally {
      setSubmitting(false);
    }

    toast.success("Password set");
    form.reset(DEFAULT_VALUES);

    await queryClient.invalidateQueries({ queryKey: queryKeys.connectedAccounts() });
  });

  return { form, isSubmitting, onSubmit };
}

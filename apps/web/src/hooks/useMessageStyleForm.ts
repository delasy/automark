"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import type { MessageStyleDto } from "@huglead/shared/dtos";
import type { SaveMessageStyleBody } from "@huglead/shared/validators";
import { useMemo } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { getErrorMessage } from "../lib/api-response";
import { refreshedFields } from "../lib/changed-fields";
import {
  isStyleChanged,
  MessageStyleFormSchema,
  type MessageStyleFormValues,
  toMessageStyleFormValues,
} from "../lib/message-style";
import { useFormRefresh } from "./useFormRefresh";
import { SAVE_FAILED_TEXTS } from "./useProductForm";
import { useSaveMessageStyle } from "./useSaveMessageStyle";
import { useUnsavedChanges } from "./useUnsavedChanges";

export function useMessageStyleForm(organizationId: string, style: MessageStyleDto) {
  const saved = useMemo(() => toMessageStyleFormValues(style), [style]);
  const { isPending: isSaving, mutateAsync: saveStyle } = useSaveMessageStyle(organizationId);
  const form = useForm<MessageStyleFormValues, unknown, SaveMessageStyleBody>({
    defaultValues: saved,
    resolver: zodResolver(MessageStyleFormSchema),
  });
  const { control, getValues, handleSubmit } = form;
  const mode = useWatch({ control, name: "mode" });
  const text = useWatch({ control, name: "text" });
  const isChanged = isStyleChanged(saved, { mode, text });

  useUnsavedChanges(isChanged);

  const fill = useFormRefresh(form, saved);

  const save = handleSubmit(async (changes) => {
    const sent = getValues();

    try {
      const { mode: savedMode, text: savedText } = toMessageStyleFormValues(
        await saveStyle(changes),
      );
      fill(
        refreshedFields(sent, getValues(), {
          mode: savedMode,
          text: changes.mode === "template" ? savedText : sent.text,
        }),
      );
      toast.success("Saved");
    } catch (err) {
      toast.error(
        getErrorMessage(err, "Couldn't save your messages. Please try again.", SAVE_FAILED_TEXTS),
      );
    }
  });

  return { control, isChanged, isSaving, mode, save };
}

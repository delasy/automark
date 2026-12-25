"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { httpStatus } from "@huglead/shared/constants";
import type { ProductDto } from "@huglead/shared/dtos";
import type { UpdateProductBody } from "@huglead/shared/validators";
import { useCallback, useLayoutEffect, useMemo, useRef, type SyntheticEvent } from "react";
import { useForm, useWatch, type DefaultValues, type UseFormReturn } from "react-hook-form";
import { toast } from "sonner";
import type * as z from "zod";
import { getErrorMessage, type StatusMessages } from "../lib/api-response";
import { changedFields, refreshedFields } from "../lib/changed-fields";
import { useUnsavedChanges } from "./useUnsavedChanges";
import { useUpdateProduct } from "./useUpdateProduct";

type ProductFormValues = Record<string, string | string[]>;

interface ProductFormOptions<Values extends ProductFormValues> {
  changesSchema: (saved: Values) => z.ZodType<UpdateProductBody, Values>;
  failedText: string;
  onSaved?: () => void;
  organizationId: string;
  product: ProductDto;
  toValues: (product: ProductDto) => Values;
}

export interface ProductForm<Values extends ProductFormValues> {
  changed: Partial<Values>;
  fill: (values: Partial<Values>) => void;
  form: UseFormReturn<Values, unknown, UpdateProductBody>;
  isChanged: boolean;
  isSaving: boolean;
  save: (event: SyntheticEvent) => Promise<void>;
}

export const SAVE_FAILED_TEXTS: StatusMessages = {
  [httpStatus.CONFLICT]:
    "Your profile is being written right now. Your changes are still here. Try again in a few minutes.",
};

export function useProductForm<Values extends ProductFormValues>({
  changesSchema,
  failedText,
  onSaved,
  organizationId,
  product,
  toValues,
}: ProductFormOptions<Values>): ProductForm<Values> {
  const saved = useMemo(() => toValues(product), [product, toValues]);
  const shown = useRef(saved);
  const { isPending: isSaving, mutateAsync: updateProduct } = useUpdateProduct();
  const form = useForm<Values, unknown, UpdateProductBody>({
    defaultValues: saved as DefaultValues<Values>,
    resolver: useMemo(() => zodResolver(changesSchema(saved)), [changesSchema, saved]),
  });
  const { control, getValues, handleSubmit, reset } = form;
  const typed = useWatch({ compute: (values: Values) => ({ ...values }), control });
  const changed = changedFields(saved, typed);
  const isChanged = Object.keys(changed).length > 0;

  useUnsavedChanges(isChanged);

  const fill = useCallback(
    (values: Partial<Values>) => {
      if (Object.keys(values).length > 0) {
        reset({ ...getValues(), ...values }, { keepFieldsRef: true });
      }
    },
    [getValues, reset],
  );

  useLayoutEffect(() => {
    fill(refreshedFields(shown.current, getValues(), saved));
    shown.current = saved;
  }, [fill, getValues, saved]);

  const save = handleSubmit(async (changes) => {
    const sent = getValues();

    try {
      const updated = await updateProduct({ changes, organizationId });
      fill(refreshedFields(sent, getValues(), toValues(updated)));
      onSaved?.();
      toast.success("Saved");
    } catch (err) {
      toast.error(getErrorMessage(err, failedText, SAVE_FAILED_TEXTS));
    }
  });

  return { changed, fill, form, isChanged, isSaving, save };
}

"use client";

import type { ProductDto } from "@huglead/shared/dtos";
import type { UpdateProductBody } from "@huglead/shared/validators";
import { getErrorMessage } from "../lib/api-response";
import { useAutosave, type Autosave, type UseAutosaveInput } from "./useAutosave";
import { SAVE_FAILED_TEXTS } from "./useProductForm";
import { useUpdateProduct } from "./useUpdateProduct";

interface ProductFieldOptions<T> extends Pick<UseAutosaveInput<T>, "page" | "validate" | "waitMs"> {
  failedText: string;
  organizationId: string;
  product: ProductDto;
  read: (product: ProductDto) => T;
  toChanges: (value: T) => UpdateProductBody;
}

export function useProductField<T>({
  failedText,
  organizationId,
  page,
  product,
  read,
  toChanges,
  validate,
  waitMs,
}: Readonly<ProductFieldOptions<T>>): Autosave<T> {
  const { mutateAsync: updateProduct } = useUpdateProduct();

  return useAutosave<T>({
    failureText: (err) => getErrorMessage(err, failedText, SAVE_FAILED_TEXTS),
    page,
    save: async (value) => read(await updateProduct({ changes: toChanges(value), organizationId })),
    savedValue: read(product),
    scope: `product:${organizationId}`,
    validate,
    waitMs,
  });
}

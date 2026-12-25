"use client";

import { useCallback, useLayoutEffect, useRef } from "react";
import type { UseFormReturn } from "react-hook-form";
import { refreshedFields } from "../lib/changed-fields";

type RefreshableValues = Record<string, string | string[]>;

export function useFormRefresh<Values extends RefreshableValues, Output>(
  { getValues, reset }: Pick<UseFormReturn<Values, unknown, Output>, "getValues" | "reset">,
  saved: Values,
): (values: Partial<Values>) => void {
  const shown = useRef(saved);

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

  return fill;
}

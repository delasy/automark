import { visibleTextListSchema } from "@huglead/shared/validators";
import * as z from "zod";

type TextListLimits = Parameters<typeof visibleTextListSchema>[0];

export function writtenTextListSchema(limits: TextListLimits, required?: string) {
  const list = visibleTextListSchema(limits);

  return z
    .array(z.string())
    .transform((items) => items.filter((item) => item.trim() !== ""))
    .pipe(required === undefined ? list : list.min(1, required));
}

import * as z from "zod";
import { cleanUntrustedText } from "../utils/untrusted-text.util.js";

interface TextListLimits {
  ITEM_MAX_LENGTH: number;
  MAX_ITEMS: number;
}

export function visibleTextSchema(maxLength: number): z.ZodString {
  return z
    .string()
    .trim()
    .max(maxLength)
    .overwrite((text) => cleanUntrustedText(text, maxLength))
    .min(1, "Write some visible text");
}

export function visibleTextListSchema({
  ITEM_MAX_LENGTH,
  MAX_ITEMS,
}: TextListLimits): z.ZodArray<z.ZodString> {
  return z.array(visibleTextSchema(ITEM_MAX_LENGTH)).max(MAX_ITEMS);
}

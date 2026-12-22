import type * as z from "zod";
import { containsAngleBrackets, containsLink } from "../utils/link-detection.util.js";

export function refineSafeName(schema: z.ZodString): z.ZodString {
  return schema
    .refine((value) => !containsAngleBrackets(value), "Cannot contain < or > characters")
    .refine((value) => !containsLink(value), "Cannot contain links");
}

import * as z from "zod";

export const FILENAME_MAX_LENGTH = 255;

export const filenameSchema = z
  .string()
  .trim()
  .min(1)
  .max(FILENAME_MAX_LENGTH)
  .regex(/^[^/\\]+$/, "Filename must not contain path separators")
  .refine((f) => f !== "." && f !== "..", "Filename must not be a path segment");

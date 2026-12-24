import { httpStatus } from "@huglead/shared/constants";
import * as z from "zod";
import type { VendorAnswer } from "./vendor-request.js";

const ReportedStatusSchema = z.object({ status: z.int().min(httpStatus.BAD_REQUEST) });

export const OptionalTextSchema = z.string().nullable().catch(null);

export function reportedStatus({ body }: VendorAnswer): number | null {
  const parsed = ReportedStatusSchema.safeParse(body);
  return parsed.success ? parsed.data.status : null;
}

export function usableItems<T>(itemSchema: z.ZodType<T>) {
  return z.array(z.unknown()).transform((items, ctx): T[] => {
    const usable = items.flatMap((item) => {
      const parsed = itemSchema.safeParse(item);
      return parsed.success ? [parsed.data] : [];
    });

    if (items.length > 0 && usable.length === 0) {
      ctx.addIssue({ code: "custom", message: "no usable item" });
    }

    return usable;
  });
}

import type { MessageTemplate } from "@huglead/db";
import { ToolError } from "./define-tool.js";

export const NO_PRODUCT = {
  status: "no_product",
  next_step: "Ask the founder for their product's website, and call set_product with it.",
} as const;

export function productNotFound(): ToolError {
  return new ToolError(
    "not_found",
    "There is no product with this product_id. Call get_product to see which products exist.",
  );
}

export function describeTemplate({ channel, instructions, text, version }: MessageTemplate) {
  return { channel, text, instructions, version };
}

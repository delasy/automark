import * as z from "zod";
import { productLimits } from "../constants/product.constant.js";
import { templateProblem } from "../utils/message-template.util.js";
import { visibleTextSchema } from "./visible-text.validator.js";

const MessageTemplateTextSchema = visibleTextSchema(
  productLimits.messageTemplate.MAX_LENGTH,
).superRefine((text, context) => {
  const message = templateProblem(text);

  if (message !== null) {
    context.addIssue({ code: "custom", message });
  }
});

export const SaveMessageStyleBodySchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("ai") }),
  z.object({ mode: z.literal("template"), text: MessageTemplateTextSchema }),
]);

export type SaveMessageStyleBody = z.infer<typeof SaveMessageStyleBodySchema>;

export const PreviewMessageTemplateBodySchema = z.object({
  leadId: z.uuid().nullable().describe("The lead to write to, null for the first that fits"),
  text: MessageTemplateTextSchema,
});

export type PreviewMessageTemplateBody = z.infer<typeof PreviewMessageTemplateBodySchema>;

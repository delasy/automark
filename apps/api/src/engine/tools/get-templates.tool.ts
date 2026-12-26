import { MessageChannel, repositories } from "@huglead/db";
import * as z from "zod";
import { draftingConstants, templatePlaceholders } from "../drafting/constants.js";
import { savedTemplateText, usesOwnTemplate } from "../drafting/own-template.js";
import { NO_PRODUCT, productIdSchema, productOf } from "../profile/organization-product.js";
import { defineTool } from "./define-tool.js";
import { describeTemplate } from "./template-answer.js";

const STILL_READING =
  "The product has no templates yet, because its website is still being read: call get_product to see how far it is.";
const OWN_TEMPLATE =
  "The founder writes with `own_template`: their own words, the same for every channel, where Huglead fills in the variables and never guesses. The `templates` below only guide Huglead when it writes itself, so do not use them now. The founder changes this in Huglead, in the settings under Messages.";
const SHOW_AND_CHANGE =
  "Show the founder the template they want to change, and change it with update_template. Huglead does not follow a template whose `in_use` is false: it writes each of those messages for that person alone.";

function nextStep(ownTemplate: string | null, templateCount: number): string {
  if (ownTemplate !== null) {
    return OWN_TEMPLATE;
  }

  return templateCount === 0 ? STILL_READING : SHOW_AND_CHANGE;
}

export const getTemplatesTool = defineTool({
  action: "readMessages",
  name: "get_templates",
  title: "Get the message templates",
  description:
    "Gives the message templates, one per channel: `reply` is a public answer under the post, `direct` a private message, `email` an email. Huglead follows a template once the founder has set it (`in_use`); before that, it writes each message freely and the template is only a suggestion. An empty `text` means that only the instructions count. `text` is the message with placeholders in braces, such as {signal}, and `instructions` tell the writer about style. `placeholders` explains the only placeholders there are, and `limits` says how many characters each field may have. `own_template` is null unless the founder writes every message with their own template instead. Call it before update_template, or to write a message yourself for a lead that has none.",
  input: z.object({
    product_id: productIdSchema,
  }),
  hints: { readOnly: true, destructive: false },
  handler: async ({ organizationId }, { product_id: productId }) => {
    const [product, stored] = await Promise.all([
      productOf(organizationId, productId),
      repositories.messageTemplate.listByOrganizationId(organizationId),
    ]);

    if (product === null) {
      return NO_PRODUCT;
    }

    const ownTemplate = usesOwnTemplate(product, stored) ? savedTemplateText(stored) : null;
    const templates = Object.values(MessageChannel).flatMap((channel) =>
      stored.filter((template) => template.channel === channel).map(describeTemplate),
    );

    return {
      status: "found",
      products: [
        { product_id: product.id, name: product.name, own_template: ownTemplate, templates },
      ],
      placeholders: templatePlaceholders,
      limits: {
        text: draftingConstants.templateMaxLength,
        instructions: draftingConstants.instructionsMaxLength,
      },
      next_step: nextStep(ownTemplate, templates.length),
    };
  },
});

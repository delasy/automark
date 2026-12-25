import { MessageChannel, repositories } from "@huglead/db";
import * as z from "zod";
import { draftingConstants, templatePlaceholders } from "../drafting/constants.js";
import { NO_PRODUCT, productNotFound } from "../profile/organization-product.js";
import { defineTool } from "./define-tool.js";
import { describeTemplate } from "./template-answer.js";

const STILL_READING =
  "A product with an empty `templates` list has none yet, because its website is still being read: call get_product to see how far it is.";
const SHOW_AND_CHANGE =
  "Show the founder the template they want to change, and change it with update_template.";

export const getTemplatesTool = defineTool({
  name: "get_templates",
  title: "Get the message templates",
  description:
    "Gives the templates Huglead writes every first message from, one per product and channel: `reply` is a public answer under the post, `direct` a private message, `email` an email. `text` is the message with placeholders in braces, such as {signal}, and `instructions` tell the writer about style. `placeholders` explains the only placeholders there are, and `limits` says how many characters each field may have. Call it before update_template, or to write a message yourself for a lead that has none.",
  input: z.object({
    product_id: z
      .string()
      .optional()
      .describe("Only this product's templates. Leave it out for the templates of all products."),
  }),
  hints: { readOnly: true, destructive: false },
  requiresPlan: true,
  handler: async ({ organizationId }, { product_id: productId }) => {
    const [organizationProducts, templates] = await Promise.all([
      repositories.product.listByOrganizationId(organizationId),
      repositories.messageTemplate.listByOrganizationId(organizationId),
    ]);
    const products = organizationProducts.filter(
      ({ id }) => productId === undefined || id === productId,
    );

    if (products.length === 0) {
      if (productId !== undefined) {
        throw productNotFound();
      }

      return NO_PRODUCT;
    }

    const described = products.map(({ id, name }) => ({
      product_id: id,
      name,
      templates: Object.values(MessageChannel).flatMap((channel) =>
        templates
          .filter((template) => template.productId === id && template.channel === channel)
          .map(describeTemplate),
      ),
    }));
    const steps = [
      described.some((product) => product.templates.length === 0) && STILL_READING,
      described.some((product) => product.templates.length > 0) && SHOW_AND_CHANGE,
    ];

    return {
      status: "found",
      products: described,
      placeholders: templatePlaceholders,
      limits: {
        text: draftingConstants.templateMaxLength,
        instructions: draftingConstants.instructionsMaxLength,
      },
      next_step: steps.filter(Boolean).join(" "),
    };
  },
});

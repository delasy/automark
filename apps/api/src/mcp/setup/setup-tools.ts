import { getProductInput } from "../../engine/tools/get-product.tool.js";
import { getStartedInput } from "../../engine/tools/get-started.tool.js";
import { listLeadsInput } from "../../engine/tools/list-leads.tool.js";
import { leadPreviewService } from "../../services/index.js";
import { confirmSetup } from "./confirm-setup.js";
import { correctProduct } from "./correct-product.js";
import { describePreview } from "./preview-answer.js";
import { setUpProduct } from "./set-up-product.js";
import { checkoutUrl, describeSetup, setupHead, summarizeSetup } from "./setup-answer.js";
import { assertNamed, type SetupHandler, setupHandler } from "./setup-call.js";

export const setupTools: ReadonlyMap<string, SetupHandler> = new Map([
  ["get_started", setupHandler(getStartedInput, async (call) => summarizeSetup(call))],
  [
    "get_product",
    setupHandler(getProductInput, async (call, { product_id: productId }) => {
      assertNamed(call.product, productId);
      return describeSetup(call);
    }),
  ],
  ["set_product", setUpProduct],
  ["update_product", correctProduct],
  ["confirm_setup", confirmSetup],
  [
    "list_leads",
    setupHandler(listLeadsInput, async (call, { product_id: productId }) => {
      const { organization, product } = call;
      assertNamed(product, productId);
      const preview = organization === null ? null : await leadPreviewService.find(organization.id);

      return organization === null || preview === null
        ? summarizeSetup(call)
        : {
            ...setupHead(call),
            checkout_url: checkoutUrl(organization.id),
            ...describePreview(preview),
          };
    }),
  ],
]);

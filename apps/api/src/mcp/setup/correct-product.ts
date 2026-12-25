import type { Product } from "@huglead/db";
import { isPlanningPreview } from "@huglead/shared/dtos";
import type { UpdateProductBody } from "@huglead/shared/validators";
import { toProductChanges, updateProductInput } from "../../engine/tools/update-product.tool.js";
import { productService } from "../../services/index.js";
import { currentSetup, describeSetup } from "./setup-answer.js";
import { assertNamed, setupHandler } from "./setup-call.js";
import { setupStageOf } from "./setup-stage.js";

const STILL_WORKING = "Nothing was changed, because Huglead is still working on it.";

function keepCustomer({ icp, offer }: Product, changes: UpdateProductBody): UpdateProductBody {
  return offer === ""
    ? changes
    : {
        ...changes,
        offer: changes.offer ?? offer,
        idealCustomer: changes.idealCustomer ?? icp,
      };
}

export const correctProduct = setupHandler(updateProductInput, async (call, input) => {
  const { organization, product } = call;

  assertNamed(product, input.product_id);

  const stage = setupStageOf(product);

  if (organization === null || product === null || stage === "no_product") {
    return describeSetup(call);
  }

  if (stage === "working" || isPlanningPreview(product)) {
    return describeSetup(call, STILL_WORKING);
  }

  const { id: organizationId } = organization;

  if (product.status === "building") {
    await productService.startManually(organizationId, undefined);
  }

  const changes = toProductChanges(input, product);
  const isPastTargeting = stage === "preview" || stage === "payment";
  const updated = await productService.updateOfOrganization(
    organizationId,
    isPastTargeting ? keepCustomer(product, changes) : changes,
  );

  if (stage === "targeting_to_confirm" && product.offer !== "" && updated.offer === "") {
    await productService.saveOnboardingStep(organizationId, { step: "goals" });
  }

  return describeSetup(await currentSetup(organizationId));
});

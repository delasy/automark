import { settledValue } from "@huglead/async-utils";
import { type Product, repositories } from "@huglead/db";
import type { EngineMessageOf } from "../messages.js";
import { isMissingKey, reportMissingKey } from "../missing-key.js";
import {
  describeProduct,
  findBuilding,
  isStillCurrent,
  type ProfileChanges,
} from "../profile/store-profile.js";
import { areTargetsWritten, writeTargets, writeWords } from "../profile/write-customer.js";
import { writeProfile } from "../profile/write-profile.js";
import { withSecondTry } from "../vendor-error.js";

async function describeFirst(product: Product): Promise<Partial<ProfileChanges> | null> {
  if (product.offer !== "" && product.icp !== "") {
    return {};
  }

  const changes = await describeProduct(product, (...input) =>
    withSecondTry(() => writeProfile(...input)),
  );

  if (changes !== null) {
    const isRenewal = product.keywordSuggestions.length > 0;
    const goesOn = await (isRenewal
      ? isStillCurrent(product)
      : repositories.product.saveProgress(product, changes));

    return goesOn ? changes : null;
  }

  if (await isStillCurrent(product)) {
    throw new Error("The description does not say what the product does or who it is for");
  }

  return null;
}

async function storeTargets(product: Product): Promise<void> {
  if (!areTargetsWritten(product)) {
    await repositories.product.saveProgress(product, await writeTargets(product));
  }
}

async function writeCustomer(found: Product): Promise<void> {
  const changes = await describeFirst(found);

  if (changes === null) {
    return;
  }

  const product = { ...found, ...changes };
  const [targets, words] = await Promise.allSettled([storeTargets(product), writeWords(product)]);
  settledValue(targets);

  await repositories.product.updateIfUnchanged(product, {
    ...changes,
    ...settledValue(words),
    status: "ready",
  });
}

export async function writeCustomerJob({
  productId,
  startedAt,
}: EngineMessageOf<"customer.write">): Promise<void> {
  const found = await findBuilding(productId, startedAt);

  if (found === null) {
    return;
  }

  try {
    await writeCustomer(found);
  } catch (err) {
    await repositories.product.updateIfUnchanged(found, { status: "ready" });

    if (!isMissingKey(err)) {
      throw err;
    }

    await reportMissingKey("OPENROUTER_API_KEY");
  }
}

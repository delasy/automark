import { type Product, type ProductUpdate, repositories } from "@huglead/db";
import { enqueue } from "../enqueue.js";

export async function startBuild(product: Product, undo: ProductUpdate = {}): Promise<void> {
  try {
    await enqueue({
      type: "profile.build",
      productId: product.id,
      startedAt: product.updatedAt.toISOString(),
    });
  } catch (err) {
    await repositories.product.updateIfUnchanged(product, { ...undo, status: "needs_description" });
    throw err;
  }
}

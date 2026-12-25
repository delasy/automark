import { isOnboarding, type Product } from "@huglead/db";
import { profileConstants } from "./constants.js";

export function isBuildStalled({ status, updatedAt }: Product): boolean {
  return (
    status === "building" &&
    Date.now() - updatedAt.getTime() >= profileConstants.buildStalledAfterMs
  );
}

export function shownStatus(product: Product): Product["status"] {
  return isBuildStalled(product) && !isOnboarding(product) ? "needs_description" : product.status;
}

export function needsDescription(product: Product): boolean {
  return product.status === "needs_description" || isBuildStalled(product);
}

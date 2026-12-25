import type { Product } from "@huglead/db";
import { profileConstants } from "./constants.js";

export function isBuildStalled({ status, updatedAt }: Product): boolean {
  return (
    status === "building" &&
    Date.now() - updatedAt.getTime() >= profileConstants.buildStalledAfterMs
  );
}

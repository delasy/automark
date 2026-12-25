import type { Product } from "@huglead/db";

export function hasCustomer({ icp, keywordSuggestions, offer, status }: Product): boolean {
  return status !== "building" && offer !== "" && icp !== "" && keywordSuggestions.length > 0;
}

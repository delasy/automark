import type { KeywordSuggestionsDto, ProductDto } from "@huglead/shared/dtos";
import { hasWrittenCustomer } from "./onboarding-steps";

export type KeywordIdeasOutcome = "added" | "failed" | "limit_reached" | "none" | "not_allowed";

export const keywordIdeasText: Readonly<Record<KeywordIdeasOutcome, string>> = {
  added: "More suggestions added.",
  failed: "That didn't work. Try again, or add your own.",
  limit_reached: "You've reached the limit. You can still add your own.",
  none: "We found no new keywords. You can still add your own.",
  not_allowed: "We can't suggest more here. You can still add your own.",
};

export function keywordIdeasOutcome(
  answer: KeywordSuggestionsDto | undefined,
): KeywordIdeasOutcome {
  if (answer?.status === "found") {
    return answer.added === 0 ? "none" : "added";
  }

  const reason = answer?.reason;
  return reason === "limit_reached" || reason === "not_allowed" ? reason : "failed";
}

export function canSuggestKeywords(product: ProductDto | null): boolean {
  return product?.onboardingStep === null
    ? product.status === "ready" || product.status === "paused"
    : hasWrittenCustomer(product);
}

export function openSuggestions(
  product: Pick<ProductDto, "keywordSuggestions"> | null,
  chosen: readonly string[],
): string[] {
  const taken = new Set(chosen.map((keyword) => keyword.toLowerCase()));
  return (product?.keywordSuggestions ?? []).filter(
    (suggestion) => !taken.has(suggestion.toLowerCase()),
  );
}

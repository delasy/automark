import type { ProductAnalysisDto, ProductDto } from "@huglead/shared/dtos";

type WrittenProduct = Pick<
  ProductDto,
  "idealCustomer" | "keywordSuggestions" | "offer" | "targetTitles"
>;

export type CustomerLineState = "active" | "done" | "waiting";

export interface CustomerLine {
  label: string;
  state: CustomerLineState;
}

export type CustomerProblem = "failed" | "limit_reached" | "not_allowed";

export const customerProblemText: Readonly<Record<CustomerProblem, string>> = {
  failed: "We couldn't work out your ideal customer. Try again, or fill it in yourself.",
  limit_reached: "You've reached today's limit. Fill it in yourself now.",
  not_allowed: "We can't do this for your organization. You can fill it in yourself.",
};

export function customerProblemOf(answer: ProductAnalysisDto | undefined): CustomerProblem {
  const reason = answer?.status === "refused" ? answer.reason : null;
  return reason === "limit_reached" || reason === "not_allowed" ? reason : "failed";
}

export function customerLines(product: WrittenProduct | null): CustomerLine[] {
  const isDescribed = product !== null && product.offer !== "" && product.idealCustomer !== "";
  const stateOf = (stored: readonly string[] | undefined): CustomerLineState => {
    if (!isDescribed) {
      return "waiting";
    }

    return stored === undefined || stored.length === 0 ? "active" : "done";
  };

  return [
    { label: "Reading your company profile", state: isDescribed ? "done" : "active" },
    { label: "Choosing job titles and companies", state: stateOf(product?.targetTitles) },
    { label: "Finding keywords and who to skip", state: stateOf(product?.keywordSuggestions) },
  ];
}

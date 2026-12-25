"use client";

import { productLimits } from "@huglead/shared/constants";
import type { ProductDto } from "@huglead/shared/dtos";
import type { KeywordIdeas } from "../../../hooks/useKeywordIdeas";
import type { TargetingForm } from "../../../hooks/useTargetingDraft";
import { openSuggestions } from "../../../lib/keyword-ideas";
import { hasWrittenCustomer } from "../../../lib/onboarding-steps";
import { typedFieldLimits } from "../../../lib/targeting-draft";
import { ChipField } from "../../forms/ChipField";
import { KeywordSuggestions } from "./KeywordSuggestions";

interface KeywordsFieldProps {
  ideas: KeywordIdeas;
  product: ProductDto | null;
  targeting: TargetingForm;
}

export function KeywordsField({ ideas, product, targeting }: Readonly<KeywordsFieldProps>) {
  const { change, problemOf, setTyped, typed, values } = targeting;
  const { keywords } = values;
  const suggestions = openSuggestions(product, keywords);
  const canSuggest = hasWrittenCustomer(product);
  const isFull = keywords.length >= productLimits.keywords.MAX_ITEMS;

  return (
    <>
      <ChipField
        emptyText="Without keywords, we choose what to search for."
        itemName="keyword"
        label="Keywords"
        limits={typedFieldLimits.keywords}
        onChange={(next) => change({ keywords: next })}
        onTextChange={(text) => setTyped("keywords", text)}
        placeholder="Add a keyword"
        problem={problemOf("keywords")}
        text={typed.keywords ?? ""}
        values={keywords}
      />
      {!isFull && (canSuggest || suggestions.length > 0) ? (
        <KeywordSuggestions
          ideas={canSuggest ? ideas : null}
          onAdd={(keyword) => change({ keywords: [...keywords, keyword] })}
          suggestions={suggestions}
        />
      ) : null}
    </>
  );
}

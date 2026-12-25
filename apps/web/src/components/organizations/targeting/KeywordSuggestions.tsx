"use client";

import { Button, cn, Text } from "@huglead/ui";
import { useRef } from "react";
import type { KeywordIdeas } from "../../../hooks/useKeywordIdeas";
import { keywordIdeasText } from "../../../lib/keyword-ideas";
import { LabeledGroup } from "../../forms/LabeledGroup";
import { SuggestionChips } from "../../forms/SuggestionChips";

interface KeywordSuggestionsProps {
  askLabel: string;
  ideas: KeywordIdeas | null;
  onAdd: (keyword: string) => void;
  suggestions: readonly string[];
}

export function KeywordSuggestions({
  askLabel,
  ideas,
  onAdd,
  suggestions,
}: Readonly<KeywordSuggestionsProps>) {
  const groupRef = useRef<HTMLDivElement>(null);
  const outcome = ideas?.outcome ?? null;

  return (
    <LabeledGroup className="gap-3" label="Suggestions" ref={groupRef}>
      <SuggestionChips
        after={
          ideas === null ? undefined : (
            <Button
              aria-busy={ideas.isAsking || undefined}
              onClick={ideas.ask}
              size="sm"
              softDisabled={ideas.isAsking}
              variant="plain"
            >
              {ideas.isAsking ? "Suggesting\u2026" : askLabel}
            </Button>
          )
        }
        onAdd={onAdd}
        onLastAdded={() => groupRef.current?.focus({ preventScroll: true })}
        values={suggestions}
      />
      <Text
        className={cn(
          outcome === null || outcome === "added"
            ? "sr-only"
            : "-mt-1 text-dense/4.5 text-fg-muted",
        )}
        role="status"
      >
        {outcome === null ? null : keywordIdeasText[outcome]}
      </Text>
    </LabeledGroup>
  );
}

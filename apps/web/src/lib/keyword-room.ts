import type { KeywordsWithoutRoomDto } from "@huglead/shared/dtos";
import { sourceNames } from "./lead-labels";

type SearchedSource = KeywordsWithoutRoomDto[number]["sources"][number];

const SEARCHED_SOURCES: readonly SearchedSource[] = ["reddit", "x", "linkedin"];

export function keywordRoomNotes(
  withoutRoom: KeywordsWithoutRoomDto,
  chosen: readonly string[],
): string[] {
  const full = SEARCHED_SOURCES.map((source) => ({
    keywords: withoutRoom
      .filter(({ keyword, sources }) => sources.includes(source) && chosen.includes(keyword))
      .map(({ keyword }) => keyword),
    name: sourceNames[source],
  })).filter(({ keywords }) => keywords.length > 0);
  const notes = full.map(({ keywords, name }) =>
    keywords.length === chosen.length
      ? `${name} has no room left for any of them.`
      : `${name} has no room left for these: ${keywords.join(", ")}.`,
  );

  return full.some(({ keywords }) => keywords.length < chosen.length)
    ? [...notes, "Removing another keyword makes room."]
    : notes;
}

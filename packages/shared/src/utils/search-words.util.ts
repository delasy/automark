const SEARCH_WORD = /[\p{L}\p{N}][\p{L}\p{M}\p{N}+#'\u2018\u2019]*/gu;

export function searchWordStarts(text: string): number[] {
  return Array.from(text.matchAll(SEARCH_WORD), ({ index }) => index);
}

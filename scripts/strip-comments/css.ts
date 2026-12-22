import {
  blockCommentEnd,
  scan,
  stripLexed,
  WORD,
  wordEnd,
  type LexToken,
  type Stripper,
} from "./edits.ts";

type CssKind = "comment" | "space" | "string" | "url" | "word" | "punct";

const DIRECTIVE = /^(!|prettier-ignore|stylelint-|biome-ignore|[#@] ?sourceMappingURL)/;
const QUOTE = /["']/;
const SPACE = /[ \t\r\n\f]/;

function stringEnd(text: string, at: number): number {
  const quote = text.charAt(at);
  let i = at + 1;
  while (i < text.length) {
    const ch = text.charAt(i);
    if (ch === "\\") i += 2;
    else if (ch === quote) return i + 1;
    else if (ch === "\n") break;
    else i++;
  }
  throw new Error(`unterminated string at offset ${at}`);
}

function unquotedUrlEnd(text: string, open: number): number | null {
  let i = open + 1;
  while (SPACE.test(text.charAt(i))) i++;
  if (QUOTE.test(text.charAt(i))) return null;
  while (i < text.length) {
    const ch = text.charAt(i);
    if (ch === "\\") i += 2;
    else if (ch === ")") return i + 1;
    else i++;
  }
  throw new Error(`unterminated url( at offset ${open}`);
}

function spaceEnd(text: string, at: number): number {
  let end = at + 1;
  while (SPACE.test(text.charAt(end))) end++;
  return end;
}

function lexCss(text: string): LexToken<CssKind>[] {
  return scan(text, (ch, i, push) => {
    if (SPACE.test(ch)) return push("space", spaceEnd(text, i));
    if (ch === "/" && text[i + 1] === "*") return push("comment", blockCommentEnd(text, i));
    if (QUOTE.test(ch)) return push("string", stringEnd(text, i));
    if (ch === "\\") return push("punct", i + 2);
    if (WORD.test(ch)) {
      const end = wordEnd(text, i);
      const urlEnd =
        text.slice(i, end).toLowerCase() === "url" && text[end] === "("
          ? unquotedUrlEnd(text, end)
          : null;
      return push(urlEnd === null ? "word" : "url", urlEnd ?? end);
    }
    return push("punct", i + 1);
  });
}

function commentBody(raw: string): string {
  return raw.slice(2, -2).trim();
}

export const stripCss: Stripper = (_file, original) =>
  stripLexed(original, lexCss, commentBody, (body) => DIRECTIVE.test(body), {
    keepSpaceFromEitherSide: true,
  });

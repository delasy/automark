import {
  lineEndOf,
  scan,
  stripLexed,
  WORD,
  wordEnd,
  type LexToken,
  type Stripper,
} from "./edits.ts";

type PrismaKind = "comment" | "newline" | "string" | "word" | "punct";

function stringEnd(text: string, at: number): number {
  let i = at + 1;
  while (i < text.length) {
    const ch = text.charAt(i);
    if (ch === "\\") i += 2;
    else if (ch === '"') return i + 1;
    else if (ch === "\n") break;
    else i++;
  }
  throw new Error(`unterminated string at offset ${at}`);
}

function lexPrisma(text: string): LexToken<PrismaKind>[] {
  return scan(text, (ch, i, push) => {
    if (ch === "\n") return push("newline", i + 1);
    if (ch === " " || ch === "\t" || ch === "\r") return i + 1;
    if (ch === "/" && text[i + 1] === "/") return push("comment", lineEndOf(text, i));
    if (ch === '"') return push("string", stringEnd(text, i));
    if (WORD.test(ch)) return push("word", wordEnd(text, i));
    return push("punct", i + 1);
  });
}

function commentBody(raw: string): string {
  return raw.replace(/^\/{2,}\s*/, "").trim();
}

export const stripPrisma: Stripper = (_file, original) =>
  stripLexed(original, lexPrisma, commentBody);

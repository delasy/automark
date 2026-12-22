import {
  hashBody,
  type LexToken,
  lineEndOf,
  lineNumber,
  scan,
  stripLexed,
  type Stripper,
} from "./edits.ts";

interface Word {
  end: number;
  isString: boolean;
}

const PREFIXES = new Set(["r", "u", "b", "f", "t", "br", "rb", "fr", "rf", "tr", "rt"]);
const IDENT = /[\w\u0080-\uffff]/;
const ENCODING = /coding[:=][ \t]*[-\w.]+/;
const DIRECTIVE =
  /(?:^|#)[ \t]*(?:type:|noqa\b|pragma\b|fmt:|pylint:|pyright:|mypy:|isort:|ruff:|flake8:|nosec\b)/i;

function unterminated(what: string, text: string, at: number): never {
  throw new Error(`unterminated ${what} at line ${lineNumber(text, at)}`);
}

function specEnd(text: string, at: number): number {
  let i = at;
  while (i < text.length) {
    const ch = text.charAt(i);
    if (ch === "}") return i + 1;
    if (ch === "{") i = fieldEnd(text, i + 1);
    else i += ch === "\\" ? 2 : 1;
  }
  return unterminated("f-string format spec", text, at);
}

function fieldEnd(text: string, at: number): number {
  let depth = 0;
  let i = at;
  while (i < text.length) {
    const ch = text.charAt(i);
    if (ch === "'" || ch === '"') i = stringEnd(text, i, false);
    else if (IDENT.test(ch)) i = nameOrStringEnd(text, i).end;
    else if (ch === "#") i = lineEndOf(text, i);
    else if (ch === ":" && depth === 0) return specEnd(text, i + 1);
    else if (ch === "}" && depth === 0) return i + 1;
    else {
      if ("([{".includes(ch)) depth++;
      else if (")]}".includes(ch)) depth--;
      i++;
    }
  }
  return unterminated("f-string field", text, at);
}

function stringEnd(text: string, at: number, formatted: boolean): number {
  const quote = text.charAt(at);
  const close = text.startsWith(quote.repeat(3), at) ? quote.repeat(3) : quote;
  let i = at + close.length;
  while (i < text.length) {
    const ch = text.charAt(i);
    if (ch === "\\") i += 2;
    else if (text.startsWith(close, i)) return i + close.length;
    else if (ch === "\n" && close.length === 1) break;
    else if (formatted && ch === "{") i = text[i + 1] === "{" ? i + 2 : fieldEnd(text, i + 1);
    else i++;
  }
  return unterminated("string", text, at);
}

function nameOrStringEnd(text: string, at: number): Word {
  let end = at;
  while (end < text.length && IDENT.test(text.charAt(end))) end++;
  const prefix = text.slice(at, end).toLowerCase();
  const quote = text[end];
  if ((quote === "'" || quote === '"') && PREFIXES.has(prefix)) {
    return { end: stringEnd(text, end, /[ft]/.test(prefix)), isString: true };
  }
  return { end, isString: false };
}

function lexPython(text: string): LexToken[] {
  let lineStart = true;
  return scan(text, (ch, i, push) => {
    if (lineStart) {
      lineStart = false;
      let end = i;
      while (text[end] === " " || text[end] === "\t" || text[end] === "\f") end++;
      return end > i && !"#\r\n".includes(text[end] ?? "\n") ? push("indent", end) : end;
    }
    if (ch === "\n") {
      lineStart = true;
      return push("newline", i + 1);
    }
    if (" \t\f\r".includes(ch)) return i + 1;
    if (ch === "\\" && text[i + 1] === "\n") return i + 2;
    if (ch === "#") return push("comment", lineEndOf(text, i));
    if (ch === "'" || ch === '"') return push("string", stringEnd(text, i, false));
    if (IDENT.test(ch)) {
      const word = nameOrStringEnd(text, i);
      return push(word.isString ? "string" : "word", word.end);
    }
    return push("punct", i + 1);
  });
}

export const stripPython: Stripper = (_file, original) =>
  stripLexed(
    original,
    lexPython,
    hashBody,
    (body, pos) =>
      (pos === 0 && body.startsWith("!")) ||
      (lineNumber(original, pos) <= 2 && ENCODING.test(body)) ||
      DIRECTIVE.test(body),
  );

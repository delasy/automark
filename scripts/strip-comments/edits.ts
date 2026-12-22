export interface Span {
  pos: number;
  end: number;
}

export interface StripResult {
  text: string;
  removed: number;
  kept: string[];
}

export type Stripper = (file: string, original: string) => StripResult;

export interface LexToken<K extends string = string> extends Span {
  kind: K;
}

type Push<K extends string> = (kind: K, end: number) => number;

type Step<K extends string> = (ch: string, at: number, push: Push<K>) => number;

interface Edit {
  start: number;
  end: number;
  text: string;
  wholeLine: boolean;
}

export interface CutOptions {
  keepSpaceFromEitherSide?: boolean;
}

export const AUTO_GENERATED = /^AUTO-GENERATED/;
export const WORD = /[A-Za-z0-9_\-.]/;

const MERGES = /^(?:[\w$][\w$]|[-+*/%=<>!&|^~?.:][-+*/%=<>!&|^~?.:])$/;
const BLANK_LINE = /[ \t]*\n/y;

export function unchanged(original: string, kept: string[]): StripResult {
  return { text: original, removed: 0, kept };
}

export function toolErrorText(err: unknown): string {
  const stderr = err instanceof Error && "stderr" in err ? String(err.stderr).trim() : "";
  return stderr.split("\n").find(Boolean) ?? (err instanceof Error ? err.message : String(err));
}

function lineStartOf(text: string, pos: number): number {
  const nl = text.lastIndexOf("\n", pos - 1);
  return nl === -1 ? 0 : nl + 1;
}

export function lineEndOf(text: string, pos: number): number {
  const nl = text.indexOf("\n", pos);
  return nl === -1 ? text.length : nl;
}

export function lineNumber(text: string, pos: number): number {
  return text.slice(0, pos).split("\n").length;
}

export function hashBody(raw: string): string {
  return raw.replace(/^#+\s*/, "").trim();
}

export function lexHashLines(
  text: string,
  codeEnd: (start: number, end: number) => number,
): LexToken[] {
  const tokens: LexToken[] = [];
  let at = 0;
  while (at < text.length) {
    let end = lineEndOf(text, at);
    const first = text.slice(at, end).search(/\S/);
    if (first !== -1 && text[at + first] === "#") {
      tokens.push({ kind: "comment", pos: at + first, end });
    } else if (first !== -1) {
      end = codeEnd(at, end);
      tokens.push({ kind: "code", pos: at, end });
    }
    if (end < text.length) tokens.push({ kind: "newline", pos: end, end: end + 1 });
    at = end + 1;
  }
  return tokens;
}

export function scan<K extends string>(text: string, step: Step<K>): LexToken<K>[] {
  const tokens: LexToken<K>[] = [];
  let at = 0;
  const push: Push<K> = (kind, end) => {
    tokens.push({ kind, pos: at, end });
    return end;
  };
  while (at < text.length) at = step(text.charAt(at), at, push);
  return tokens;
}

export function wordEnd(text: string, at: number): number {
  let end = at + 1;
  while (end < text.length && WORD.test(text.charAt(end))) end++;
  return end;
}

export function blockCommentEnd(text: string, at: number): number {
  const close = text.indexOf("*/", at + 2);
  if (close === -1) throw new Error(`unterminated /* comment at offset ${at}`);
  return close + 2;
}

function isBlank(text: string, from: number, to: number): boolean {
  return /^[ \t]*$/.test(text.slice(from, to));
}

function wholeLineEdit(text: string, ls: number, le: number): Edit {
  return { start: ls, end: le < text.length ? le + 1 : le, text: "", wholeLine: true };
}

function groupAdjacent(text: string, spans: Span[]): Span[] {
  const groups: Span[] = [];
  for (const span of spans) {
    const last = groups.at(-1);
    if (last && isBlank(text, last.end, span.pos)) last.end = span.end;
    else groups.push({ ...span });
  }
  return groups;
}

function commentEdit(text: string, span: Span, options: CutOptions): Edit {
  const ls = lineStartOf(text, span.pos);
  const le = lineEndOf(text, span.end);
  const prefixBlank = isBlank(text, ls, span.pos);
  if (prefixBlank && isBlank(text, span.end, le)) return wholeLineEdit(text, ls, le);

  let start = span.pos;
  let end = span.end;
  while (end < text.length && (text[end] === " " || text[end] === "\t")) end++;
  if (prefixBlank) return { start, end, text: "", wholeLine: false };

  while (start > ls && (text[start - 1] === " " || text[start - 1] === "\t")) start--;
  const next = text[end] ?? "\n";
  const spaced = options.keepSpaceFromEitherSide
    ? start < span.pos || end > span.end
    : start < span.pos && end > span.end;
  const glue = next !== "\n" && (spaced || MERGES.test(text[start - 1] + next));
  return { start, end, text: glue ? " " : "", wholeLine: false };
}

function exactEdit(text: string, span: Span): Edit {
  const ls = lineStartOf(text, span.pos);
  const le = lineEndOf(text, span.end);
  if (isBlank(text, ls, span.pos) && isBlank(text, span.end, le)) {
    return wholeLineEdit(text, ls, le);
  }
  return { start: span.pos, end: span.end, text: "", wholeLine: false };
}

function endsAfterBlankLine(out: string): boolean {
  if (out === "") return true;
  if (!out.endsWith("\n")) return false;
  let i = out.length - 2;
  while (i >= 0 && (out[i] === " " || out[i] === "\t")) i--;
  return out[i] === "\n";
}

function skipBlankLines(text: string, cursor: number, all: boolean): number {
  let at = cursor;
  for (;;) {
    BLANK_LINE.lastIndex = at;
    const match = BLANK_LINE.exec(text);
    if (!match) return at;
    at += match[0].length;
    if (!all) return at;
  }
}

export function cutSpans(
  text: string,
  comments: Span[],
  exact: Span[] = [],
  options: CutOptions = {},
): string {
  const sorted = [...comments].sort((a, b) => a.pos - b.pos);
  const edits = groupAdjacent(text, sorted)
    .map((span) => commentEdit(text, span, options))
    .concat(exact.map((span) => exactEdit(text, span)))
    .sort((a, b) => a.start - b.start);

  edits.reduce((prevEnd, edit) => {
    if (edit.start < prevEnd) throw new Error(`overlapping edits at offset ${edit.start}`);
    return edit.end;
  }, 0);

  let out = "";
  let cursor = 0;
  edits.forEach((edit, i) => {
    out += text.slice(cursor, edit.start) + edit.text;
    cursor = edit.end;
    if (edit.wholeLine && endsAfterBlankLine(out)) {
      const limit = edits[i + 1]?.start ?? text.length;
      cursor = Math.min(skipBlankLines(text, cursor, out === ""), limit);
    }
  });
  out += text.slice(cursor);

  if (edits.at(-1)?.wholeLine && cursor === text.length) {
    out = out.replace(/\n(?:[ \t]*\n)+$/, "\n");
  }
  return out;
}

function significant(text: string, tokens: LexToken[]): string[] {
  const out: string[] = [];
  let gap = "";
  for (const token of tokens) {
    if (token.kind === "comment") continue;
    if (token.kind === "newline") gap = "\n";
    else if (token.kind === "space") gap ||= " ";
    else {
      if (gap && out.length) out.push(gap);
      gap = "";
      out.push(text.slice(token.pos, token.end));
    }
  }
  return out;
}

function checkDrift(expected: string[], actual: string[]): void {
  const drift = expected.findIndex((t, i) => t !== actual[i]);
  if (expected.length === actual.length && drift === -1) return;
  const at = drift === -1 ? Math.min(expected.length, actual.length) : drift;
  throw new Error(
    `token drift at #${at}: ${JSON.stringify(expected[at])} -> ${JSON.stringify(actual[at])}`,
  );
}

export function stripLexed(
  original: string,
  lex: (text: string) => LexToken[],
  commentBody: (raw: string) => string,
  directive?: (body: string, pos: number) => boolean,
  options: CutOptions = {},
): StripResult {
  const tokens = lex(original);
  const kept: string[] = [];
  const removable: Span[] = [];
  for (const token of tokens) {
    if (token.kind !== "comment") continue;
    const body = commentBody(original.slice(token.pos, token.end));
    if (AUTO_GENERATED.test(body)) kept.push("auto-generated");
    else if (directive?.(body, token.pos)) kept.push("directive");
    else removable.push(token);
  }
  if (!removable.length) return unchanged(original, kept);

  const stripped = cutSpans(original, removable, [], options);
  checkDrift(significant(original, tokens), significant(stripped, lex(stripped)));
  return { text: stripped, removed: removable.length, kept };
}

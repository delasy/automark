import { isDeepStrictEqual } from "node:util";
import ts from "typescript";
import * as z from "zod";
import { AUTO_GENERATED, cutSpans, type Span, type Stripper, unchanged } from "./edits.ts";

interface Token {
  kind: ts.SyntaxKind;
  text: string;
  pos: number;
}

const PARSED_SOURCE = z.object({ parseDiagnostics: z.array(z.unknown()) });
const DIRECTIVE =
  /^(eslint-|@ts-|prettier-ignore|biome-ignore|oxlint-|istanbul ignore|c8 ignore|v8 ignore|\/ ?<reference|@vitest-|@jsx|@refresh|(webpack|turbopack)[A-Z]|@vite-|[#@]__(PURE|NO_SIDE_EFFECTS)__|@license|@preserve|global\b|globals\b|type-coverage:|noinspection|deno-|@flow|@babel|[#@]? ?source[Mm]ap[Pp]ing[Uu]RL|@vue|jscpd:ignore-(start|end)\b|react-doctor-disable|organize-imports-ignore\b|#debug-agent-(start|end)\b)/;
const LEGAL = /^\/[/*]!/;
const FALLTHROUGH = /falls?\s?through/i;
const NEXT_CLAUSE = /^\s*(case\b|default\s*:)/;
const HIGHLIGHT_TAG = /^[A-Za-z][\w+#.-]{0,15}$/;
const JSON_EXT = /\.jsonc?$/;
const JS_EXT = /\.[mc]?js$/;

function scriptKind(file: string): ts.ScriptKind {
  if (JSON_EXT.test(file)) return ts.ScriptKind.JSON;
  if (JS_EXT.test(file)) return ts.ScriptKind.JS;
  return file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
}

function parse(file: string, text: string): ts.SourceFile {
  return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, scriptKind(file));
}

function parseErrorCount(sf: ts.SourceFile): number {
  const r = PARSED_SOURCE.safeParse(sf);
  return r.success ? r.data.parseDiagnostics.length : 0;
}

function isJSDoc(node: ts.Node): boolean {
  return node.kind >= ts.SyntaxKind.FirstJSDocNode && node.kind <= ts.SyntaxKind.LastJSDocNode;
}

function eachLeaf(sf: ts.SourceFile, visit: (leaf: ts.Node) => void): void {
  const walk = (node: ts.Node): void => {
    if (isJSDoc(node)) return;
    const kids = node.getChildren(sf);
    if (kids.length === 0) {
      visit(node);
      return;
    }
    for (const kid of kids) walk(kid);
  };
  walk(sf);
}

function leafTokens(sf: ts.SourceFile): Token[] {
  const out: Token[] = [];
  eachLeaf(sf, (leaf) => {
    out.push({ kind: leaf.kind, text: leaf.getText(sf), pos: leaf.getStart(sf) });
  });
  return out;
}

function collectComments(sf: ts.SourceFile, text: string): ts.CommentRange[] {
  const found = new Map<number, ts.CommentRange>();
  eachLeaf(sf, (leaf) => {
    const lead = ts.getLeadingCommentRanges(text, leaf.getFullStart()) ?? [];
    const trail = ts.getTrailingCommentRanges(text, leaf.getEnd()) ?? [];
    for (const range of lead.concat(trail)) found.set(range.pos, range);
  });
  return [...found.values()].sort((a, b) => a.pos - b.pos);
}

function innerOf(raw: string): string {
  if (raw.startsWith("//")) return raw.slice(2);
  return raw.slice(2, raw.endsWith("*/") ? -2 : undefined);
}

function normalized(raw: string): string {
  return innerOf(raw)
    .split("\n")
    .map((line) => line.replace(/^[\s*]+/, "").trim())
    .filter(Boolean)
    .join(" ")
    .trim();
}

function isHighlightTag(raw: string, text: string, end: number): boolean {
  if (!raw.startsWith("/*") || raw.includes("\n")) return false;
  if (!HIGHLIGHT_TAG.test(innerOf(raw).trim())) return false;
  let i = end;
  while (i < text.length && (text[i] === " " || text[i] === "\t")) i++;
  return text[i] === "`";
}

function preserveReason(
  raw: string,
  text: string,
  comment: Span,
  emptyBlocks: Span[],
): string | null {
  if (AUTO_GENERATED.test(normalized(raw))) return "auto-generated";
  if (DIRECTIVE.test(innerOf(raw).trim()) || LEGAL.test(raw)) return "directive";
  if (FALLTHROUGH.test(raw) && NEXT_CLAUSE.test(text.slice(comment.end))) return "directive";
  if (emptyBlocks.some((b) => comment.pos > b.pos && comment.end < b.end)) return "empty-block";
  if (isHighlightTag(raw, text, comment.end)) return "highlight";
  return null;
}

function emptyJsxExpressions(sf: ts.SourceFile): Span[] {
  const out: Span[] = [];
  const walk = (node: ts.Node): void => {
    if (ts.isJsxExpression(node) && !node.expression) {
      out.push({ pos: node.getStart(sf), end: node.getEnd() });
    }
    ts.forEachChild(node, walk);
  };
  walk(sf);
  return out;
}

function noEmptyBlocks(sf: ts.SourceFile): Span[] {
  const out: Span[] = [];
  const walk = (node: ts.Node): void => {
    const empty =
      (ts.isBlock(node) && node.statements.length === 0 && !ts.isFunctionLike(node.parent)) ||
      (ts.isCaseBlock(node) && node.clauses.length === 0);
    if (empty) out.push({ pos: node.getStart(sf), end: node.getEnd() });
    ts.forEachChild(node, walk);
  };
  walk(sf);
  return out;
}

function assertSameTokens(expected: Token[], actual: Token[]): void {
  if (expected.length !== actual.length) {
    throw new Error(`token count ${expected.length} -> ${actual.length}`);
  }
  expected.forEach((want, i) => {
    const got = actual[i];
    if (got && want.kind === got.kind && want.text === got.text) return;
    throw new Error(
      `token drift at #${i}: ${JSON.stringify(want.text)} -> ${JSON.stringify(got?.text)}`,
    );
  });
}

function jsonValue(file: string, text: string): unknown {
  const { config, error } = ts.parseConfigFileTextToJson(file, text);
  if (error)
    throw new Error(
      `does not parse as JSON: ${ts.flattenDiagnosticMessageText(error.messageText, " ")}`,
    );
  return config;
}

export const stripTsParsed: Stripper = (file, original) => {
  const sf = parse(file, original);
  const isJson = JSON_EXT.test(file);
  const jsx = !isJson && sf.languageVariant === ts.LanguageVariant.JSX;
  const jsxHoles = jsx ? emptyJsxExpressions(sf) : [];
  const emptyBlocks = isJson ? [] : noEmptyBlocks(sf);
  const kept: string[] = [];
  const keptSpans: Span[] = [];
  const removable: Span[] = [];

  for (const comment of collectComments(sf, original)) {
    const raw = original.slice(comment.pos, comment.end);
    const keep = preserveReason(raw, original, comment, emptyBlocks);
    if (keep) {
      kept.push(keep);
      keptSpans.push(comment);
    } else {
      removable.push({ pos: comment.pos, end: comment.end });
    }
  }

  if (!removable.length) return unchanged(original, kept);

  const within = (s: Span, h: Span): boolean => s.pos >= h.pos && s.end <= h.end;
  const removedHoles = jsxHoles.filter(
    (h) => removable.some((c) => within(c, h)) && !keptSpans.some((c) => within(c, h)),
  );
  const comments = removable.filter((c) => !removedHoles.some((h) => within(c, h)));
  const removed = removable.length;

  const before = isJson ? jsonValue(file, original) : undefined;
  const text = cutSpans(original, comments, removedHoles);
  const after = parse(file, text);

  if (parseErrorCount(after) > parseErrorCount(sf)) throw new Error("introduced a parse error");
  assertSameTokens(
    leafTokens(sf).filter((t) => !removedHoles.some((h) => t.pos >= h.pos && t.pos < h.end)),
    leafTokens(after),
  );
  if (isJson && !isDeepStrictEqual(before, jsonValue(file, text))) {
    throw new Error("JSON value changed");
  }
  return { text, removed, kept };
};

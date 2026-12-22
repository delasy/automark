import { isDeepStrictEqual } from "node:util";
import { type CST, parseAllDocuments, Parser } from "yaml";
import { AUTO_GENERATED, cutSpans, type Span, type Stripper, unchanged } from "./edits.ts";

const DIRECTIVE = /^(yaml-language-server:|prettier-ignore|yamllint |eslint-|zizmor:|renovate:)/;
const PINNED_ACTION = /\buses:\s*["']?[^\s"'#]+@[0-9a-f]{40}["']?\s*$/;
const VERSION_NOTE = /^(v?\d|tag=)/;

function collect(token: CST.Token | null | undefined, out: Span[]): void {
  if (!token) return;
  const all = (tokens: readonly CST.Token[] | undefined): void => {
    for (const t of tokens ?? []) collect(t, out);
  };
  switch (token.type) {
    case "comment":
      out.push({ pos: token.offset, end: token.offset + token.source.length });
      return;
    case "document":
      all(token.start);
      collect(token.value, out);
      all(token.end);
      return;
    case "doc-end":
    case "alias":
    case "scalar":
    case "single-quoted-scalar":
    case "double-quoted-scalar":
      all(token.end);
      return;
    case "block-scalar":
      all(token.props);
      return;
    case "block-map":
    case "block-seq":
    case "flow-collection":
      if (token.type === "flow-collection") collect(token.start, out);
      for (const item of token.items) {
        all(item.start);
        collect(item.key, out);
        all(item.sep);
        collect(item.value, out);
      }
      if (token.type === "flow-collection") all(token.end);
      return;
    default:
      return;
  }
}

function commentSpans(text: string): Span[] {
  const out: Span[] = [];
  for (const token of new Parser().parse(text)) collect(token, out);
  const unique = new Map<number, Span>();
  for (const s of out) unique.set(s.pos, s);
  return [...unique.values()].sort((a, b) => a.pos - b.pos);
}

function preserveReason(text: string, span: Span): string | null {
  const raw = text.slice(span.pos, span.end);
  if (span.pos === 0 && raw.startsWith("#!")) return "directive";
  const body = raw.replace(/^#+\s*/, "");
  if (AUTO_GENERATED.test(body)) return "auto-generated";
  if (DIRECTIVE.test(body)) return "directive";
  const lineStart = text.lastIndexOf("\n", span.pos - 1) + 1;
  if (PINNED_ACTION.test(text.slice(lineStart, span.pos)) && VERSION_NOTE.test(body)) {
    return "pinned-version";
  }
  return null;
}

function documents(text: string, what: string): unknown[] {
  const docs = parseAllDocuments(text);
  const [streamError] = "empty" in docs ? docs.errors : [];
  if (streamError) throw new Error(`${what}: ${streamError.message.split("\n")[0]}`);
  const values: unknown[] = [];
  for (const doc of docs) {
    const [error] = doc.errors;
    if (error) throw new Error(`${what}: ${error.message.split("\n")[0]}`);
    values.push(doc.toJS({ maxAliasCount: -1 }));
  }
  return values;
}

export const stripYaml: Stripper = (_file, original) => {
  const kept: string[] = [];
  const removable: Span[] = [];
  for (const span of commentSpans(original)) {
    const keep = preserveReason(original, span);
    if (keep) kept.push(keep);
    else removable.push(span);
  }
  if (!removable.length) return unchanged(original, kept);

  const before = documents(original, "does not parse as YAML");
  const text = cutSpans(original, removable);
  if (!isDeepStrictEqual(before, documents(text, "stripping broke the YAML"))) {
    throw new Error("YAML documents changed");
  }
  return { text, removed: removable.length, kept };
};

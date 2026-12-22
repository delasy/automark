import { execFileSync } from "node:child_process";
import {
  AUTO_GENERATED,
  cutSpans,
  type Span,
  type Stripper,
  toolErrorText,
  unchanged,
} from "./edits.ts";

type CaseMode = "subject" | "in" | "pattern" | "body";

interface Heredoc {
  delimiter: string;
  tabs: boolean;
}

interface Scope {
  cases: CaseMode[];
  wordStart: boolean;
  cmdStart: boolean;
}

const DIRECTIVE = /^#[ \t]*shellcheck\s/;
const KEYWORD = /(case|esac|in|if|then|else|elif|do|while|until|time|!|\{)(?=[ \t\n;&|()<>]|$)/y;
const KEEPS_CMD_START = new Set([
  "if",
  "then",
  "else",
  "elif",
  "do",
  "while",
  "until",
  "time",
  "!",
  "{",
]);
const DELIMITER_END = /[ \t\n;&|()<>]/;
const WRAPPER = "__strip_comments_check";

function lexShell(text: string): Span[] {
  const comments: Span[] = [];
  const pending: Heredoc[] = [];
  let i = 0;

  function fail(what: string, at: number): never {
    const line = text.slice(0, at).split("\n").length;
    throw new Error(`${what} at line ${line}`);
  }

  function lineEnd(at: number): number {
    const nl = text.indexOf("\n", at);
    return nl === -1 ? text.length : nl;
  }

  function singleQuoted(): void {
    const close = text.indexOf("'", i + 1);
    if (close === -1) fail("unterminated ' string", i);
    i = close + 1;
  }

  function escapedUntil(close: string, what: string, from: number): void {
    while (i < text.length) {
      const ch = text.charAt(i);
      if (ch === "\\") i += 2;
      else if (ch === close) {
        i++;
        return;
      } else i++;
    }
    fail(`unterminated ${what}`, from);
  }

  function backtick(): void {
    const from = i;
    i++;
    escapedUntil("`", "` substitution", from);
  }

  function doubleQuoted(): void {
    const from = i;
    i++;
    while (i < text.length) {
      const ch = text.charAt(i);
      if (ch === "\\") i += 2;
      else if (ch === '"') {
        i++;
        return;
      } else if (ch === "$") dollar(true);
      else if (ch === "`") backtick();
      else i++;
    }
    fail('unterminated " string', from);
  }

  function parameter(quoted: boolean, from: number): void {
    while (i < text.length) {
      const ch = text.charAt(i);
      if (ch === "\\") i += 2;
      else if (ch === "}") {
        i++;
        return;
      } else if (ch === "$") dollar(quoted);
      else if (ch === '"') doubleQuoted();
      else if (ch === "'" && !quoted) singleQuoted();
      else if (ch === "`") backtick();
      else i++;
    }
    fail("unterminated ${", from);
  }

  function arithmetic(from: number): void {
    let depth = 0;
    while (i < text.length) {
      const ch = text.charAt(i);
      if (ch === "\\") i += 2;
      else if (ch === "(") {
        depth++;
        i++;
      } else if (ch === ")") {
        if (depth === 0 && text[i + 1] === ")") {
          i += 2;
          return;
        }
        if (depth === 0) fail("unbalanced ) in arithmetic", i);
        depth--;
        i++;
      } else if (ch === "$") dollar(true);
      else if (ch === '"') doubleQuoted();
      else if (ch === "'") singleQuoted();
      else if (ch === "`") backtick();
      else i++;
    }
    fail("unterminated ((", from);
  }

  function dollar(quoted: boolean): void {
    const from = i;
    const next = text[i + 1];
    if (next === "(" && text[i + 2] === "(") {
      i += 3;
      arithmetic(from);
    } else if (next === "(") {
      i += 2;
      commands(true, from);
    } else if (next === "{") {
      i += 2;
      parameter(quoted, from);
    } else if (next === "'" && !quoted) {
      i += 2;
      escapedUntil("'", "$' string", from);
    } else if (next === '"' && !quoted) {
      i++;
      doubleQuoted();
    } else i++;
  }

  function heredocOperator(): void {
    const from = i;
    i += 2;
    const tabs = text[i] === "-";
    if (tabs) i++;
    while (text[i] === " " || text[i] === "\t") i++;
    let delimiter = "";
    while (i < text.length && !DELIMITER_END.test(text.charAt(i))) {
      const ch = text.charAt(i);
      if (ch === "'" || ch === '"') {
        const close = text.indexOf(ch, i + 1);
        if (close === -1) fail("unterminated heredoc delimiter", from);
        delimiter += text.slice(i + 1, close);
        i = close + 1;
      } else if (ch === "\\") {
        delimiter += text.charAt(i + 1);
        i += 2;
      } else {
        delimiter += ch;
        i++;
      }
    }
    if (!delimiter) fail("heredoc without a delimiter", from);
    pending.push({ delimiter, tabs });
  }

  function heredocBodies(): void {
    for (const doc of pending.splice(0)) {
      const from = i;
      for (;;) {
        if (i >= text.length) fail(`unterminated heredoc <<${doc.delimiter}`, from);
        const end = lineEnd(i);
        const line = doc.tabs ? text.slice(i, end).replace(/^\t+/, "") : text.slice(i, end);
        i = end < text.length ? end + 1 : end;
        if (line === doc.delimiter) break;
      }
    }
  }

  function beginWord(scope: Scope, keyword: string | null): void {
    const { cases } = scope;
    const top = cases.at(-1);
    if (top === "subject") {
      cases[cases.length - 1] = "in";
      return;
    }
    if (top === "in") {
      if (keyword === "in") {
        cases[cases.length - 1] = "pattern";
        return;
      }
      cases.pop();
    }
    if (top === "pattern") {
      if (keyword === "esac") cases.pop();
      return;
    }
    if (scope.cmdStart && keyword === "case") cases.push("subject");
    else if (scope.cmdStart && keyword === "esac" && cases.at(-1) === "body") cases.pop();
    scope.cmdStart = keyword !== null && KEEPS_CMD_START.has(keyword);
  }

  function operator(scope: Scope): void {
    const ch = text.charAt(i);
    const { cases } = scope;
    if (ch === ";" && (text[i + 1] === ";" || text[i + 1] === "&")) {
      i += text.startsWith(";;&", i) ? 3 : 2;
      if (cases.at(-1) === "body") cases[cases.length - 1] = "pattern";
      scope.cmdStart = true;
    } else if (ch === "<" && text.startsWith("<<<", i)) i += 3;
    else if (ch === "<" && text[i + 1] === "<") {
      heredocOperator();
      scope.wordStart = false;
      return;
    } else {
      i++;
      if (ch === ";" || ch === "&" || ch === "|") scope.cmdStart = true;
    }
    scope.wordStart = true;
  }

  function commands(nested: boolean, from: number): void {
    const scope: Scope = { cases: [], wordStart: true, cmdStart: true };
    while (i < text.length) {
      const ch = text.charAt(i);
      if (ch === "\n") {
        i++;
        scope.wordStart = true;
        scope.cmdStart = true;
        if (pending.length) heredocBodies();
      } else if (ch === " " || ch === "\t") {
        i++;
        scope.wordStart = true;
      } else if (ch === "\\" && text[i + 1] === "\n") i += 2;
      else if (ch === "#" && scope.wordStart) {
        const end = lineEnd(i);
        comments.push({ pos: i, end });
        i = end;
      } else if (ch === ")") {
        if (scope.cases.at(-1) === "pattern") {
          scope.cases[scope.cases.length - 1] = "body";
          i++;
          scope.wordStart = true;
          scope.cmdStart = true;
        } else if (nested) {
          i++;
          if (scope.cases.length) fail("unterminated case", from);
          return;
        } else fail("unbalanced )", i);
      } else if (ch === "(") {
        const at = i;
        i++;
        if (scope.cases.at(-1) !== "pattern") {
          if (scope.wordStart && text[i] === "(") {
            i++;
            arithmetic(at);
          } else commands(true, at);
        }
        scope.wordStart = true;
        scope.cmdStart = true;
      } else if (";&|<>".includes(ch)) operator(scope);
      else {
        let keyword: string | null = null;
        if (scope.wordStart) {
          KEYWORD.lastIndex = i;
          keyword = KEYWORD.exec(text)?.[1] ?? null;
          beginWord(scope, keyword);
          scope.wordStart = false;
        }
        if (keyword !== null) i += keyword.length;
        else if (ch === "\\") i += 2;
        else if (ch === "'") singleQuoted();
        else if (ch === '"') doubleQuoted();
        else if (ch === "`") backtick();
        else if (ch === "$") dollar(false);
        else i++;
      }
    }
    if (nested) fail("unterminated (", from);
    if (scope.cases.length) fail("unterminated case", from);
    if (pending.length) fail(`unterminated heredoc <<${pending[0]?.delimiter}`, text.length);
  }

  commands(false, 0);
  return comments;
}

function preserveReason(text: string, span: Span): string | null {
  const raw = text.slice(span.pos, span.end);
  if (span.pos === 0 && raw.startsWith("#!")) return "directive";
  if (AUTO_GENERATED.test(raw.replace(/^#+\s*/, ""))) return "auto-generated";
  if (DIRECTIVE.test(raw)) return "directive";
  return null;
}

function afterEscape(text: string, span: Span): boolean {
  let at = span.pos;
  while (at > 0 && (text[at - 1] === " " || text[at - 1] === "\t")) at--;
  return at < span.pos && text[at - 1] === "\\";
}

function bash(args: string[], input: string, what: string): string {
  try {
    return execFileSync("bash", ["--norc", "--noprofile", ...args], {
      input,
      encoding: "utf8",
      stdio: ["pipe", "pipe", "pipe"],
    });
  } catch (err) {
    throw new Error(`${what}: ${toolErrorText(err)}`, { cause: err });
  }
}

function printed(text: string, what: string): string[] {
  const body = text.endsWith("\n") ? text : `${text}\n`;
  return bash([], `${WRAPPER}() {\n${body}}\ndeclare -f ${WRAPPER}\n`, what).split("\n");
}

export const stripShell: Stripper = (_file, original) => {
  const kept: string[] = [];
  const removable: Span[] = [];
  const exact: Span[] = [];
  for (const span of lexShell(original)) {
    const keep = preserveReason(original, span);
    if (keep) kept.push(keep);
    else if (afterEscape(original, span)) exact.push(span);
    else removable.push(span);
  }
  if (!removable.length && !exact.length) return unchanged(original, kept);

  bash(["-n"], original, "does not parse (bash -n)");
  const text = cutSpans(original, removable, exact);
  bash(["-n"], text, "stripping broke the script (bash -n)");
  const expected = printed(original, "bash cannot print the original as a function");
  const actual = printed(text, "bash cannot print the stripped script as a function");
  const drift = expected.findIndex((line, n) => line !== actual[n]);
  if (expected.length !== actual.length || drift !== -1) {
    const at = drift === -1 ? Math.min(expected.length, actual.length) : drift;
    throw new Error(
      `declare -f drift at line ${at + 1}: ${JSON.stringify(expected[at])} -> ${JSON.stringify(actual[at])}`,
    );
  }
  return { text, removed: removable.length + exact.length, kept };
};

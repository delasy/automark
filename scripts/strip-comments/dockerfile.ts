import {
  hashBody,
  lexHashLines,
  lineEndOf,
  lineNumber,
  stripLexed,
  type LexToken,
  type Stripper,
} from "./edits.ts";

interface Heredoc {
  delimiter: string;
  tabs: boolean;
}

interface Header {
  end: number;
  escape: string;
}

const PARSER_DIRECTIVE = /^[ \t]*#[ \t]*(syntax|escape|check)[ \t]*=[ \t]*(\S?)/i;
const HEREDOC = /(?<!<)<<(?!<)(-?)[ \t]*(["']?)([A-Za-z_][\w.-]*)\2/g;

function header(text: string): Header {
  let at = 0;
  let escape = "\\";
  while (at < text.length) {
    const end = lineEndOf(text, at);
    const match = PARSER_DIRECTIVE.exec(text.slice(at, end));
    if (!match) break;
    if (match[1]?.toLowerCase() === "escape" && match[2]) escape = match[2];
    at = end + 1;
  }
  return { end: at, escape };
}

function heredocEnd(text: string, from: number, doc: Heredoc): number {
  let at = from;
  while (at < text.length) {
    const start = at + 1;
    at = lineEndOf(text, start);
    const line = text.slice(start, at).replace(/\r$/, "");
    if ((doc.tabs ? line.replace(/^\t+/, "") : line) === doc.delimiter) return at;
  }
  throw new Error(`unterminated heredoc <<${doc.delimiter} at line ${lineNumber(text, from)}`);
}

function lexDockerfile(text: string): LexToken[] {
  const continued = header(text).escape === "`" ? /`[ \t]*\r?$/ : /\\[ \t]*\r?$/;
  const pending: Heredoc[] = [];
  return lexHashLines(text, (start, end) => {
    const line = text.slice(start, end);
    for (const m of line.matchAll(HEREDOC)) {
      pending.push({ delimiter: m[3] ?? "", tabs: m[1] === "-" });
    }
    if (continued.test(line) || !pending.length) return end;
    return pending.splice(0).reduce((at, doc) => heredocEnd(text, at, doc), end);
  });
}

export const stripDockerfile: Stripper = (_file, original) => {
  const directivesEnd = header(original).end;
  return stripLexed(original, lexDockerfile, hashBody, (_body, pos) => pos < directivesEnd);
};

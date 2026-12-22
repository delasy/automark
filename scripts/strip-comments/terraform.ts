import { execFileSync } from "node:child_process";
import {
  blockCommentEnd,
  lineEndOf,
  scan,
  stripLexed,
  toolErrorText,
  WORD,
  wordEnd,
  type LexToken,
  type Stripper,
} from "./edits.ts";

type HclKind = "comment" | "newline" | "string" | "heredoc" | "word" | "punct";

const DIRECTIVE = /^(tflint-ignore|tfsec:ignore|trivy:ignore|checkov:skip|kics-scan|terrascan)/;
const HEREDOC = /<<-?([A-Za-z_][\w-]*)[ \t]*\n/y;

function templateEnd(text: string, at: number): number {
  let depth = 0;
  let i = at;
  while (i < text.length) {
    const ch = text.charAt(i);
    if (ch === '"') i = stringEnd(text, i);
    else if (ch === "#" || (ch === "/" && text[i + 1] === "/")) i = lineEndOf(text, i);
    else if (ch === "/" && text[i + 1] === "*") i = blockCommentEnd(text, i);
    else if (ch === "{") {
      depth++;
      i++;
    } else if (ch === "}") {
      if (depth === 0) return i + 1;
      depth--;
      i++;
    } else i++;
  }
  throw new Error(`unterminated template interpolation at offset ${at}`);
}

function stringEnd(text: string, at: number): number {
  let i = at + 1;
  while (i < text.length) {
    const ch = text.charAt(i);
    if (ch === "\\") i += 2;
    else if (ch === '"') return i + 1;
    else if (ch === "\n") break;
    else if ((ch === "$" || ch === "%") && text[i + 1] === "{") {
      if (text[i - 1] === ch && text[i - 2] !== ch) i += 2;
      else i = templateEnd(text, i + 2);
    } else i++;
  }
  throw new Error(`unterminated string at offset ${at}`);
}

function heredocEnd(text: string, at: number, marker: string): number {
  const closing = new RegExp(`^[ \\t]*${marker}[ \\t]*$`);
  let i = text.indexOf("\n", at) + 1;
  while (i > 0 && i <= text.length) {
    const end = lineEndOf(text, i);
    if (closing.test(text.slice(i, end))) return end;
    if (end === text.length) break;
    i = end + 1;
  }
  throw new Error(`unterminated heredoc <<${marker} at offset ${at}`);
}

function heredocMarker(text: string, at: number): string | null {
  HEREDOC.lastIndex = at;
  return HEREDOC.exec(text)?.[1] ?? null;
}

function lexHcl(text: string): LexToken<HclKind>[] {
  return scan(text, (ch, i, push) => {
    const marker = ch === "<" ? heredocMarker(text, i) : null;
    if (ch === "\n") return push("newline", i + 1);
    if (ch === " " || ch === "\t" || ch === "\r") return i + 1;
    if (ch === "#" || (ch === "/" && text[i + 1] === "/")) {
      return push("comment", lineEndOf(text, i));
    }
    if (ch === "/" && text[i + 1] === "*") return push("comment", blockCommentEnd(text, i));
    if (ch === '"') return push("string", stringEnd(text, i));
    if (marker !== null) return push("heredoc", heredocEnd(text, i, marker));
    if (WORD.test(ch)) return push("word", wordEnd(text, i));
    return push("punct", i + 1);
  });
}

function commentBody(raw: string): string {
  return raw
    .replace(/^(#|\/\/|\/\*)\s*/, "")
    .replace(/\*\/$/, "")
    .trim();
}

function terraformFmt(text: string): string {
  try {
    return execFileSync("terraform", ["fmt", "-no-color", "-"], {
      input: text,
      encoding: "utf8",
      stdio: ["pipe", "pipe", "pipe"],
    });
  } catch (err) {
    throw new Error(`terraform fmt rejected the stripped file: ${toolErrorText(err)}`, {
      cause: err,
    });
  }
}

export const stripTerraform: Stripper = (_file, original) => {
  const result = stripLexed(original, lexHcl, commentBody, (body) => DIRECTIVE.test(body));
  return result.removed ? { ...result, text: terraformFmt(result.text) } : result;
};

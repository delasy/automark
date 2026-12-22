import { execFileSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { stripCss } from "./strip-comments/css.ts";
import { stripDockerfile } from "./strip-comments/dockerfile.ts";
import type { StripResult, Stripper } from "./strip-comments/edits.ts";
import { stripIgnore } from "./strip-comments/ignore.ts";
import { stripPrisma } from "./strip-comments/prisma.ts";
import { stripPython } from "./strip-comments/python.ts";
import { stripShell } from "./strip-comments/shell.ts";
import { stripTerraform } from "./strip-comments/terraform.ts";
import { stripTsParsed } from "./strip-comments/typescript.ts";
import { stripYaml } from "./strip-comments/yaml.ts";

interface FileType {
  type: string;
  ext: RegExp;
  strip: Stripper;
  formattable: boolean;
}

interface Options {
  apply: boolean;
  run: string | null;
  scopes: string[];
  explicit: string[];
}

interface Outcome {
  file: string;
  fileType: FileType;
  result: StripResult;
}

interface Tally {
  files: number;
  comments: number;
}

const USAGE =
  "usage: bun run strip-comments [--apply] [--scope <dir>]... [<file>...]\n       bun run strip-comments --run {name} [--apply]";
const RUN_NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;
const EXCLUDED = /^(docs|\.claude)\/|(^|\/)[^/]*-lock\.(json|ya?ml)$/;
const HOOK_SCRIPT = /^\.claude\/hooks\/.+\.sh$/;
const IGNORE_FILE = /(^|\/)\.[\w.-]*ignore$/;
const SCRIPT_FILE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;
const DEBUG_MARKER = /^[ \t]*\/\/ #debug-agent-start\b/m;
const GENERATED = /^(?:#![^\n]*\n)?[^\n]*AUTO-GENERATED/;

const TYPES: FileType[] = [
  { type: "tsx", ext: /\.tsx$/, strip: stripTsParsed, formattable: true },
  { type: "ts", ext: /\.(ts|mts|cts)$/, strip: stripTsParsed, formattable: true },
  { type: "js", ext: /\.(js|mjs|cjs)$/, strip: stripTsParsed, formattable: true },
  { type: "jsonc", ext: /\.jsonc$/, strip: stripTsParsed, formattable: true },
  { type: "json", ext: /\.json$/, strip: stripTsParsed, formattable: true },
  { type: "yaml", ext: /\.ya?ml$/, strip: stripYaml, formattable: true },
  { type: "css", ext: /\.css$/, strip: stripCss, formattable: true },
  { type: "tf", ext: /\.tf$/, strip: stripTerraform, formattable: false },
  { type: "tfvars", ext: /\.tfvars(\.example)?$/, strip: stripTerraform, formattable: false },
  { type: "sh", ext: /\.sh$/, strip: stripShell, formattable: false },
  { type: "prisma", ext: /\.prisma$/, strip: stripPrisma, formattable: false },
  { type: "py", ext: /\.py$/, strip: stripPython, formattable: false },
  {
    type: "dockerfile",
    ext: /(^|\/)Dockerfile(\.[^/]+)?$/,
    strip: stripDockerfile,
    formattable: false,
  },
];
const IGNORE_TYPE: FileType = {
  type: "ignore",
  ext: IGNORE_FILE,
  strip: stripIgnore,
  formattable: false,
};

function usage(message: string): never {
  console.error(`strip-comments: ${message}\n${USAGE}`);
  process.exit(2);
}

function parseArgs(argv: string[]): Options {
  const options: Options = { apply: false, run: null, scopes: [], explicit: [] };
  const queue = [...argv];
  for (let arg = queue.shift(); arg !== undefined; arg = queue.shift()) {
    if (arg === "--apply") options.apply = true;
    else if (arg === "--scope" || arg === "--run") {
      const value = queue.shift();
      if (!value) usage(`${arg} needs a value`);
      if (arg === "--scope") options.scopes.push(value);
      else options.run = value;
    } else if (arg.startsWith("--")) usage(`unknown flag ${arg}`);
    else options.explicit.push(arg);
  }
  if (options.run !== null) {
    if (!RUN_NAME.test(options.run)) usage(`bad name '${options.run}'`);
    if (options.scopes.length || options.explicit.length) usage("--run takes no --scope or files");
  }
  return options;
}

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

function nulList(out: string): string[] {
  return out.split("\0").filter(Boolean);
}

function typeOf(file: string): FileType | null {
  return TYPES.find((t) => t.ext.test(file)) ?? null;
}

function inScope(file: string): boolean {
  return (HOOK_SCRIPT.test(file) || !EXCLUDED.test(file)) && typeOf(file) !== null;
}

function changedFiles(root: string, base: string): string[] {
  const tracked = nulList(git(root, "diff", "--name-only", "-z", "--diff-filter=d", base));
  const untracked = nulList(git(root, "ls-files", "--others", "--exclude-standard", "-z"));
  return [...new Set([...tracked, ...untracked])].sort();
}

function debugMarked(root: string, files: string[]): string[] {
  return files.filter((file) => {
    if (!SCRIPT_FILE.test(file)) return false;
    try {
      return DEBUG_MARKER.test(readFileSync(join(root, file), "utf8"));
    } catch {
      return false;
    }
  });
}

function errorText(err: unknown): string {
  return err instanceof Error ? (err.message.split("\n")[0] ?? "") : String(err);
}

function formatWrite(cwd: string, files: string[]): void {
  if (!files.length) return;
  try {
    execFileSync("bun", ["fmt", "--no-script", "--log-level", "warn", ...files], {
      cwd,
      stdio: ["ignore", "ignore", "pipe"],
    });
  } catch (err) {
    const stderr = err instanceof Error && "stderr" in err ? String(err.stderr).trim() : "";
    throw new Error(`bun fmt failed: ${stderr.split("\n")[0] || errorText(err)}`, { cause: err });
  }
}

function replaceFile(path: string, text: string): void {
  const target = realpathSync(path);
  const tmp = `${target}.strip-comments-tmp`;
  writeFileSync(tmp, text);
  chmodSync(tmp, statSync(target).mode);
  renameSync(tmp, target);
}

function countBy(values: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const v of values) out[v] = (out[v] ?? 0) + 1;
  return out;
}

const options = parseArgs(process.argv.slice(2));
const root = git(process.cwd(), "rev-parse", "--show-toplevel").trim();
const reportPath = options.run ? join(root, ".factory", options.run, "strip-comments.md") : null;
const suffix = reportPath ? ` — report: ${reportPath}` : "";
let base = "";
let files: string[];

function finish(line: string, report: string[]): never {
  if (reportPath) {
    mkdirSync(dirname(reportPath), { recursive: true });
    writeFileSync(reportPath, `${report.join("\n")}\n`);
  }
  console.log(`${line}${suffix}`);
  process.exit(line.startsWith("FAIL:") ? 1 : 0);
}

if (options.run) {
  try {
    base = git(root, "merge-base", "origin/main", "HEAD").trim();
  } catch (err) {
    finish(`FAIL: no merge base of origin/main and HEAD: ${errorText(err)}`, [
      `# Comment strip — ${options.run}`,
    ]);
  }
  const changed = changedFiles(root, base);
  const marked = debugMarked(root, changed);
  if (marked.length) {
    finish(
      `FAIL: #debug-agent-start markers in ${marked.join(", ")} — run ./scripts/strip-debug.sh first`,
      [
        `# Comment strip — ${options.run}`,
        "",
        "Refused: debug instrumentation present.",
        "",
        ...marked.map((f) => `- \`${f}\``),
      ],
    );
  }
  files = changed.filter(inScope);
} else if (options.explicit.length) {
  files = options.explicit.map((f) => relative(root, resolve(f)));
} else {
  const roots = options.scopes.length ? options.scopes : ["."];
  files = nulList(git(root, "ls-files", "-z", "--", ...roots.map((s) => resolve(s)))).filter(
    inScope,
  );
}

const outcomes: Outcome[] = [];
const failures: string[] = [];
const generated: string[] = [];

files.forEach((file) => {
  const type = typeOf(file) ?? (IGNORE_FILE.test(file) ? IGNORE_TYPE : null);
  if (!type) {
    failures.push(`${file}: unsupported file type`);
    return;
  }
  let original: string;
  try {
    original = readFileSync(join(root, file), "utf8");
  } catch {
    failures.push(`${file}: cannot read`);
    return;
  }
  if (GENERATED.test(original)) {
    generated.push(file);
    return;
  }
  try {
    outcomes.push({ file, fileType: type, result: type.strip(file, original) });
  } catch (err) {
    failures.push(`${file}: ${errorText(err)}`);
  }
});

const touched = outcomes.filter((o) => o.result.removed > 0);
const removedTotal = touched.reduce((n, o) => n + o.result.removed, 0);
const kept = countBy(outcomes.flatMap((o) => o.result.kept));
const byType = new Map<string, Tally>();
for (const o of touched) {
  const tally = byType.get(o.fileType.type) ?? { files: 0, comments: 0 };
  tally.files++;
  tally.comments += o.result.removed;
  byType.set(o.fileType.type, tally);
}

if (options.apply) {
  for (const o of touched) replaceFile(join(root, o.file), o.result.text);
  const formatFiles = touched.filter((o) => o.fileType.formattable).map((o) => join(root, o.file));
  try {
    formatWrite(root, formatFiles);
  } catch (err) {
    failures.push(errorText(err));
  }
}

const typeLine = [...byType.entries()]
  .map(([type, t]) => `${type} ${t.comments} in ${t.files} files`)
  .join(", ");
const summary = [
  `mode: ${options.apply ? "APPLY" : "dry run (pass --apply to write)"}`,
  `files scanned: ${files.length}`,
  `skipped as generated: ${generated.length}`,
  `files with removable comments: ${touched.length}`,
  `comments removed: ${removedTotal}`,
  `by type: ${typeLine || "none"}`,
  `comments kept: ${JSON.stringify(kept)}`,
];

if (!options.run) for (const o of touched) console.log(`${o.result.removed}\t${o.file}`);
console.log(`\n${summary.join("\n")}`);
if (failures.length) {
  console.log(`\nFAILURES (${failures.length}) — these files were left untouched:`);
  for (const f of failures) console.log(`  ${f}`);
}

const report = [
  `# Comment strip — ${options.run}`,
  "",
  `Base \`${base.slice(0, 12)}\` (merge-base with origin/main); files the run changed, uncommitted and untracked included.`,
  "",
  ...summary.map((line) => `- ${line}`),
  "",
  "## Files",
  "",
  ...(touched.length ? touched.map((o) => `- \`${o.file}\` — ${o.result.removed}`) : ["None."]),
  ...(generated.length
    ? ["", "## Skipped as generated", "", ...generated.map((f) => `- \`${f}\``)]
    : []),
  ...(failures.length
    ? ["", "## Failures (left untouched)", "", ...failures.map((f) => `- ${f}`)]
    : []),
];

const verb = options.apply ? "stripped" : "would strip";
finish(
  failures.length
    ? `FAIL: ${failures.length} failures, first ${failures[0]}`
    : `OK: ${verb} ${removedTotal} comments from ${touched.length} of ${files.length} files`,
  report,
);

import { execFileSync } from "node:child_process";

const SCRIPT_FILE = /\.(js|jsx|ts|tsx|mjs|cjs)$/;

const WORKFLOW_FILE = /(^|\/)\.github\/workflows\/[^/]+\.ya?ml$/;

const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8" });

const stagedFiles = () =>
  git("diff", "--cached", "--name-only", "--no-renames", "-z").split("\0").filter(Boolean);

const isReleaseOnly = () => {
  const staged = stagedFiles();
  if (
    !staged.every(
      (file) => file === "package.json" || file.startsWith("packages/shared/src/changelog/"),
    )
  ) {
    return false;
  }
  return git("diff", "--cached", "-U0", "--", "package.json")
    .split("\n")
    .filter((line) => /^[+-](?![+-])/.test(line))
    .every((line) => /^[+-]\s*"version":/.test(line));
};

const checkCommand = () => {
  if (isReleaseOnly()) {
    return "bun run turbo run type-check lint --filter=@automark/shared";
  }
  return "bun run check:pre-commit";
};

export default {
  "*.{js,jsx,ts,tsx,mjs,cjs,json,jsonc,jsonl,md,mdx,yaml,yml,css,scss,prisma}": [
    "bun fmt --no-script --ignore-unknown",
    (files: string[]) => {
      const workflows = files.filter((file) => WORKFLOW_FILE.test(file));
      return workflows.length > 0 ? `actionlint -pyflakes= ${workflows.join(" ")}` : [];
    },
    (files: string[]) => (files.some((file) => SCRIPT_FILE.test(file)) ? checkCommand() : []),
  ],
  "*.sh": ["shellcheck"],
  "bun.lock": ["bun scripts/check-lockfile-sources.ts"],
};

import * as z from "zod";

const REGISTRY_VERSION = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.+-]+)?$/;

const packageEntrySchema = z.tuple([z.string()], z.unknown());

const lockfileSchema = z.object({
  workspaces: z.record(z.string(), z.unknown()),
  packages: z.record(z.string(), packageEntrySchema),
});

type PackageEntry = z.infer<typeof packageEntrySchema>;

function exoticSource(spec: string): string | undefined {
  if (spec.startsWith("git+") || spec.startsWith("git:")) return "git";
  if (spec.startsWith("github:")) return "GitHub";
  if (spec.startsWith("http:") || spec.startsWith("https:")) return "a URL";
  if (/^(file|link|root):/.test(spec) || /\.(tgz|tar\.gz)$/.test(spec))
    return "a local path or tarball";
  if (!REGISTRY_VERSION.test(spec)) return "a non-registry source";
  return undefined;
}

function entryProblems(key: string, entry: PackageEntry, workspaces: Set<string>): string[] {
  const [resolution, registry, , integrity] = entry;
  const at = resolution.indexOf("@", 1);
  const spec = at === -1 ? "" : resolution.slice(at + 1);
  if (spec.startsWith("workspace:")) {
    const path = spec.slice("workspace:".length);
    return workspaces.has(path) ? [] : [`${key}: ${resolution} names no workspace in bun.lock`];
  }
  const source = exoticSource(spec);
  if (source !== undefined) return [`${key}: ${resolution} resolves to ${source}`];
  const problems: string[] = [];
  if (registry !== "") {
    problems.push(`${key}: ${resolution} comes from ${String(registry)}, not the default registry`);
  }
  if (typeof integrity !== "string" || !integrity.startsWith("sha512-")) {
    problems.push(`${key}: ${resolution} has no sha512- integrity`);
  }
  return problems;
}

const lockfile = process.argv[2] ?? "bun.lock";
const parsed = lockfileSchema.safeParse(Bun.JSONC.parse(await Bun.file(lockfile).text()));
if (!parsed.success) {
  console.error(`${lockfile}: not a bun.lock with workspaces and packages maps`);
  console.error(z.prettifyError(parsed.error));
  process.exit(1);
}

const workspaces = new Set(Object.keys(parsed.data.workspaces));
const entries = Object.entries(parsed.data.packages);
const problems = entries.flatMap(([key, entry]) => entryProblems(key, entry, workspaces));

for (const problem of problems) console.error(`${lockfile}: ${problem}`);
if (problems.length > 0) process.exit(1);
console.log(
  `${lockfile}: all ${entries.length} packages come from a workspace or the registry with a sha512 integrity`,
);

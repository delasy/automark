import { appendFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import * as z from "zod";
import { parseShape } from "../packages/db/scripts/parse-shape.ts";

export { parseShape };

export const ROOT = resolve(import.meta.dir, "..");
const TURBO_ROOT = "$TURBO_ROOT$/";

const IGNORED_DEPENDENCY = "@huglead/eslint-config";

const LOCAL_D1_SUITE = "@huglead/api";

const SOLO_SUITE = "@huglead/web";

const FULL_EVERYWHERE_PATHS = new Set(["bun.lock", "bunfig.toml", "package.json", "turbo.json"]);
const FULL_EVERYWHERE_PREFIXES = [
  "patches/",
  "packages/vitest-config/",
  "packages/typescript-config/",
];
const ROOT_TSCONFIG = /^tsconfig[^/]*\.json$/;

const CI_PIPELINE_PATHS = new Set([
  ".github/workflows/ci.yml",
  ".github/workflows/ci-scope.yml",
  ".github/workflows/e2e.yml",
  ".github/workflows/nightly.yml",
  "packages/db/scripts/parse-shape.ts",
  "scripts/ci-scope.sh",
  "scripts/ci-test-select.ts",
]);
const CI_PIPELINE_PREFIX = ".github/actions/";

const UNIT_SKIPPED_PATHS = new Set([
  "CLAUDE.md",
  "Dockerfile.dev",
  "docker-compose.external.yml",
  "docker-compose.yml",
  "dx.sh",
  ".gitignore",
]);
const UNIT_SKIPPED_PREFIXES = [".claude/", "docs/", "scripts/", ".github/"];

const OUT_OF_PROCESS_TESTS = [
  {
    sources: new Bun.Glob("apps/api/src/**"),
    test: "apps/api/tests/integration/fresh-isolate-auth.test.ts",
  },
  {
    sources: new Bun.Glob("packages/db/src/d1-client.ts"),
    test: "packages/db/tests/worker-batch-tick.test.ts",
  },
];

const TEST_FILE = /\.test\.tsx?$/;
const SOURCE_MODULE = /\.[cm]?[jt]sx?$/;
const DECLARATION = /\.d\.[cm]?ts$/;
const VITEST_SCRIPT = /^vitest run(?: --?[\w-]+(?:=\S+)?)*$/;

const GRAPH_QUERY = "{ packages { items { name path allDependents { items { name } } } } }";

const graphSchema = z.object({
  data: z.object({
    packages: z.object({
      items: z.array(
        z.object({
          name: z.string(),
          path: z.string(),
          allDependents: z.object({ items: z.array(z.object({ name: z.string() })) }),
        }),
      ),
    }),
  }),
});

const manifestSchema = z.object({ scripts: z.record(z.string(), z.string()).optional() });

const turboSchema = z.object({
  tasks: z.record(
    z.string(),
    z.object({
      dependsOn: z.array(z.string()).optional(),
      inputs: z.array(z.string()).optional(),
    }),
  ),
});

export interface Workspace {
  name: string;
  path: string;
  dependents: string[];
  testScript: string | undefined;
}

interface TestTask {
  rootInputs: Bun.Glob[];
  readsOwnBuild: boolean;
}

export type Plan =
  | { kind: "full"; trigger: string }
  | { kind: "dependent"; of: string }
  | { kind: "changed" }
  | { kind: "skipped" };

type DiffPlan = { kind: "full"; trigger: string } | { kind: "select"; plans: Map<string, Plan> };

interface Selection {
  base: string;
  fullReason: string | undefined;
  plans: Map<string, Plan>;
  outOfProcess: string[];
}

interface Options {
  base: string;
  head: string;
  full: boolean;
  output?: string;
}

function run(command: string[]): string | undefined {
  const result = Bun.spawnSync(command, { cwd: ROOT, stdout: "pipe", stderr: "pipe" });
  return result.success ? result.stdout.toString() : undefined;
}

export function git(args: string[]): string | undefined {
  return run(["git", ...args]);
}

function resolveCommit(ref: string): string | undefined {
  return git(["rev-parse", "--verify", "--quiet", `${ref}^{commit}`])?.trim();
}

export async function loadWorkspaces(): Promise<Workspace[]> {
  const output = run([process.execPath, "run", "turbo", "query", GRAPH_QUERY]);
  if (output === undefined) throw new Error("turbo query failed");
  const graph = parseShape(graphSchema, JSON.parse(output), "turbo query output");
  const items = graph.data.packages.items.filter((item) => item.path !== "");
  return Promise.all(
    items.map(async (item) => {
      const manifestPath = join(item.path, "package.json");
      const manifest = parseShape(
        manifestSchema,
        await Bun.file(join(ROOT, manifestPath)).json(),
        manifestPath,
      );
      return {
        name: item.name,
        path: item.path,
        dependents: item.allDependents.items.map((dependent) => dependent.name),
        testScript: manifest.scripts?.test,
      };
    }),
  );
}

export async function testTasks(workspaces: Workspace[]): Promise<Map<string, TestTask>> {
  const turbo = parseShape(
    turboSchema,
    Bun.JSONC.parse(await Bun.file(join(ROOT, "turbo.json")).text()),
    "turbo.json",
  );
  const tasks = new Map<string, TestTask>();
  for (const workspace of workspaces) {
    const task = turbo.tasks[`${workspace.name}#test`] ?? turbo.tasks.test;
    tasks.set(workspace.name, {
      rootInputs: (task?.inputs ?? [])
        .filter((input) => input.startsWith(TURBO_ROOT))
        .map((input) => new Bun.Glob(input.slice(TURBO_ROOT.length))),
      readsOwnBuild: task?.dependsOn?.includes("build") ?? false,
    });
  }
  return tasks;
}

export function isVitestScript(script: string | undefined): script is string {
  return script !== undefined && VITEST_SCRIPT.test(script);
}

export function isCiPipelineInput(path: string): boolean {
  return CI_PIPELINE_PATHS.has(path) || path.startsWith(CI_PIPELINE_PREFIX);
}

function fullEverywhere(path: string): boolean {
  return (
    isCiPipelineInput(path) ||
    FULL_EVERYWHERE_PATHS.has(path) ||
    ROOT_TSCONFIG.test(path) ||
    FULL_EVERYWHERE_PREFIXES.some((prefix) => path.startsWith(prefix))
  );
}

function skippedForUnit(path: string): boolean {
  if (TEST_FILE.test(path)) return false;
  if (path.endsWith(".md") || path.endsWith(".mdx")) return true;
  return UNIT_SKIPPED_PATHS.has(path) || UNIT_SKIPPED_PREFIXES.some((p) => path.startsWith(p));
}

function selectable(relativePath: string, task: TestTask | undefined): boolean {
  if (TEST_FILE.test(relativePath)) return true;
  return (
    task?.readsOwnBuild !== true &&
    relativePath.startsWith("src/") &&
    SOURCE_MODULE.test(relativePath) &&
    !DECLARATION.test(relativePath)
  );
}

export function outOfProcessTests(paths: string[]): string[] {
  return OUT_OF_PROCESS_TESTS.filter(({ sources }) =>
    paths.some((path) => sources.match(path)),
  ).map(({ test }) => test);
}

function workspaceOf(path: string, workspaces: Workspace[]): Workspace | undefined {
  return workspaces.find((candidate) => path.startsWith(`${candidate.path}/`));
}

function outOfProcessRuns(
  plans: Map<string, Plan>,
  paths: string[],
  workspaces: Workspace[],
): string[] {
  return outOfProcessTests(paths).filter((test) => {
    const workspace = workspaceOf(test, workspaces);
    if (workspace === undefined) throw new Error(`${test} is in no workspace`);
    const kind = plans.get(workspace.name)?.kind;
    return kind === "changed" || kind === "skipped";
  });
}

function fullPlans(workspaces: Workspace[], trigger: string): Map<string, Plan> {
  return new Map(workspaces.map((workspace) => [workspace.name, { kind: "full", trigger }]));
}

export function planDiff(
  paths: string[],
  workspaces: Workspace[],
  tasks: Map<string, TestTask>,
): DiffPlan {
  const plans = new Map<string, Plan>(
    workspaces.map((workspace) => [workspace.name, { kind: "skipped" }]),
  );
  const changed = new Set<string>();
  for (const path of paths) {
    if (fullEverywhere(path)) return { kind: "full", trigger: path };
    for (const [name, task] of tasks) {
      if (task.rootInputs.some((glob) => glob.match(path)) && plans.get(name)?.kind !== "full") {
        plans.set(name, { kind: "full", trigger: path });
      }
    }
    const workspace = workspaceOf(path, workspaces);
    if (workspace === undefined) {
      if (skippedForUnit(path)) continue;
      return { kind: "full", trigger: path };
    }
    changed.add(workspace.name);
    const plan = plans.get(workspace.name);
    if (plan?.kind === "full") continue;
    const relativePath = path.slice(workspace.path.length + 1);
    plans.set(
      workspace.name,
      selectable(relativePath, tasks.get(workspace.name))
        ? { kind: "changed" }
        : { kind: "full", trigger: path },
    );
  }

  for (const root of [...changed].sort()) {
    if (root === IGNORED_DEPENDENCY) continue;
    const dependents = workspaces.find((workspace) => workspace.name === root)?.dependents ?? [];
    for (const name of dependents) {
      const kind = plans.get(name)?.kind;
      if (kind === "changed" || kind === "skipped") {
        plans.set(name, { kind: "dependent", of: root });
      }
    }
  }
  return { kind: "select", plans };
}

function vitestCheckoutProblem(base: string): string | undefined {
  if (git(["diff", "--name-only", `${base}...HEAD`]) === undefined) {
    return `(git diff --name-only ${base}...HEAD failed)`;
  }
  const status = git(["status", "--porcelain", "-z", "--untracked-files=all"]);
  if (status === undefined) return "(git status failed)";
  const first = status.split("\0").find((entry) => entry !== "");
  return first === undefined ? undefined : `(${first.slice(3)} uncommitted)`;
}

async function select(options: Options, workspaces: Workspace[]): Promise<Selection> {
  const full = (reason: string, base = ""): Selection => ({
    base,
    fullReason: reason,
    plans: fullPlans(workspaces, reason),
    outOfProcess: [],
  });
  if (options.full) return full("(--full)");
  if (options.base === "") return full("(no base)");
  if (git(["rev-parse", "--is-shallow-repository"])?.trim() !== "false") {
    return full("(shallow history)");
  }
  const base = resolveCommit(options.base);
  if (base === undefined) return full(`(unresolvable base ${options.base})`);
  const head = resolveCommit(options.head);
  if (head === undefined) return full(`(unresolvable head ${options.head})`, base);
  const diff = git(["diff", "--name-only", "--no-renames", "-z", `${base}...${head}`]);
  if (diff === undefined) return full(`(git diff ${base}...${head} failed)`, base);
  const paths = diff.split("\0").filter((path) => path !== "");
  if (paths.length === 0) return full("(empty diff)", base);
  if (head === resolveCommit("HEAD")) {
    const problem = vitestCheckoutProblem(base);
    if (problem !== undefined) return full(problem, base);
  }
  console.log(`Diff ${base}...${head}: ${paths.length} files`);

  const planned = planDiff(paths, workspaces, await testTasks(workspaces));
  switch (planned.kind) {
    case "full":
      return full(planned.trigger, base);
    case "select":
      return {
        base,
        fullReason: undefined,
        plans: planned.plans,
        outOfProcess: outOfProcessRuns(planned.plans, paths, workspaces),
      };
  }
}

export function label(plan: Plan): string {
  switch (plan.kind) {
    case "full":
      return `full: ${plan.trigger}`;
    case "dependent":
      return `dependent (of ${plan.of})`;
    default:
      return plan.kind;
  }
}

function filters(workspaces: Workspace[]): string {
  return workspaces.map((workspace) => `--filter=${workspace.name}`).join(" ");
}

function planOf(selection: Selection, workspace: Workspace): Plan {
  const plan = selection.plans.get(workspace.name);
  if (plan === undefined) throw new Error(`no plan for ${workspace.name}`);
  return plan;
}

function outOfProcessIn(selection: Selection, workspace: Workspace): string[] {
  const prefix = `${workspace.path}/`;
  return selection.outOfProcess
    .filter((test) => test.startsWith(prefix))
    .map((test) => test.slice(prefix.length));
}

function printSummaryAndOutputs(selection: Selection, workspaces: Workspace[]): string[] {
  if (selection.fullReason !== undefined) {
    console.log(`Every workspace runs its full suite: ${selection.fullReason}`);
    return ["mode=full", `base=${selection.base}`, "d1=true"];
  }
  const runs = (workspace: Workspace, kinds: Plan["kind"][]): boolean =>
    kinds.includes(planOf(selection, workspace).kind);
  const vitest = workspaces.filter((workspace) => isVitestScript(workspace.testScript));
  const fullSuites = vitest.filter((workspace) => runs(workspace, ["full", "dependent"]));
  const changedSuites = vitest.filter((workspace) => runs(workspace, ["changed"]));
  const nonVitest = workspaces.filter(
    (workspace) =>
      workspace.testScript !== undefined &&
      !vitest.includes(workspace) &&
      runs(workspace, ["full", "dependent", "changed"]),
  );
  const outOfProcessSuites = vitest.filter(
    (workspace) => outOfProcessIn(selection, workspace).length > 0,
  );
  const outOfProcessEntries = outOfProcessSuites.flatMap((workspace) =>
    outOfProcessIn(selection, workspace).map((test) => `${workspace.path}:${test}`),
  );
  const selected = [...fullSuites, ...changedSuites, ...outOfProcessSuites, ...nonVitest];
  const d1 = selected.some((workspace) => workspace.name === LOCAL_D1_SUITE);
  const solo = (workspace: Workspace): boolean => workspace.name === SOLO_SUITE;
  const batched = (workspace: Workspace): boolean => !solo(workspace);
  if (selected.length === 0) {
    console.log("No workspace's tests are selected: no changed workspace or dependent has a test.");
  } else {
    console.log(
      `Selected: ${fullSuites.length} full Vitest suites, ${changedSuites.length} with --changed ${selection.base}, ${outOfProcessSuites.length} with out-of-process tests, ${nonVitest.length} non-Vitest test scripts`,
    );
  }
  console.log(
    d1
      ? `${LOCAL_D1_SUITE} runs, so the job prepares the local D1 database.`
      : `${LOCAL_D1_SUITE} runs no tests, so the job skips the local D1 setup.`,
  );
  return [
    "mode=select",
    `base=${selection.base}`,
    `d1=${d1}`,
    `full_filters=${filters(fullSuites.filter(batched))}`,
    `changed_filters=${filters(changedSuites.filter(batched))}`,
    `solo_full_filters=${filters(fullSuites.filter(solo))}`,
    `solo_changed_filters=${filters(changedSuites.filter(solo))}`,
    `out_of_process_filters=${filters(outOfProcessSuites)}`,
    `out_of_process_tests=${outOfProcessEntries.join(" ")}`,
    `non_vitest_filters=${filters(nonVitest)}`,
  ];
}

function parseOptions(): Options {
  try {
    return parseArgs({
      options: {
        base: { type: "string", default: "" },
        head: { type: "string", default: "HEAD" },
        full: { type: "boolean", default: false },
        output: { type: "string" },
      },
    }).values;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    console.error(
      "usage: bun scripts/ci-test-select.ts --base <ref> [--head <ref>] [--full] [--output <file>]",
    );
    process.exit(2);
  }
}

async function main(): Promise<void> {
  const options = parseOptions();
  let workspaces: Workspace[] = [];
  let selection: Selection;
  try {
    workspaces = await loadWorkspaces();
    selection = await select(options, workspaces);
  } catch (error) {
    const reason = `(selection failed: ${error instanceof Error ? error.message : String(error)})`;
    selection = {
      base: "",
      fullReason: reason,
      plans: fullPlans(workspaces, reason),
      outOfProcess: [],
    };
  }

  if (workspaces.length === 0) console.log(`every workspace: full: ${selection.fullReason ?? ""}`);
  for (const workspace of workspaces) {
    const note = workspace.testScript === undefined ? " (no test script)" : "";
    const outOfProcess = outOfProcessIn(selection, workspace).map((test) => `, vitest run ${test}`);
    console.log(
      `${workspace.name}: ${label(planOf(selection, workspace))}${outOfProcess.join("")}${note}`,
    );
  }
  const outputs = printSummaryAndOutputs(selection, workspaces);
  if (options.output !== undefined) await appendFile(options.output, `${outputs.join("\n")}\n`);
}

if (import.meta.main) await main();

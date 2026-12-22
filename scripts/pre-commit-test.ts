import { join } from "node:path";
import * as z from "zod";
import {
  ROOT,
  git,
  isCiPipelineInput,
  isVitestScript,
  label,
  loadWorkspaces,
  outOfProcessTests,
  parseShape,
  planDiff,
  testTasks,
  type Plan,
} from "./ci-test-select.ts";

const VITEST_RUN_PREFIX = "vitest run";
const COVERAGE_FLAG = /^--coverage(?:[.=]|$)/;
const UNIT_PROJECT = "unit";
const INTEGRATION_PROJECT = "integration";
const INTEGRATION_FILE = /\.integration\.test\.tsx?$/;
const INTEGRATION_FILE_GLOB = "**/*.integration.test.{ts,tsx}";

const listingSchema = z.array(z.object({ file: z.string(), projectName: z.string().optional() }));

function stagedFiles(): string[] {
  const output = git(["diff", "--cached", "--name-only", "--no-renames", "-z"]);
  if (output === undefined) throw new Error("git diff --cached failed");
  return output.split("\0").filter((path) => path !== "");
}

async function listUnitOnlyFlags(cwd: string): Promise<string[] | undefined> {
  const child = Bun.spawn(
    [process.execPath, "run", "vitest", "list", "--filesOnly", "--json", "--passWithNoTests"],
    { cwd, stdout: "pipe", stderr: "inherit" },
  );
  const [exitCode, stdout] = await Promise.all([child.exited, new Response(child.stdout).text()]);
  if (exitCode !== 0) throw new Error(`vitest list failed in ${cwd}`);
  const listing = parseShape(listingSchema, JSON.parse(stdout), `vitest list in ${cwd}`);
  const hasUnitProject = listing.some((entry) => entry.projectName === UNIT_PROJECT);
  const unitFiles = listing.filter(
    (entry) =>
      (hasUnitProject
        ? entry.projectName === UNIT_PROJECT
        : entry.projectName !== INTEGRATION_PROJECT) && !INTEGRATION_FILE.test(entry.file),
  );
  if (unitFiles.length === 0) return undefined;
  const project = hasUnitProject ? UNIT_PROJECT : `!${INTEGRATION_PROJECT}`;
  return ["--project", project, "--exclude", INTEGRATION_FILE_GLOB];
}

function vitestArgs(
  workspacePath: string,
  script: string,
  plan: Plan,
  paths: string[],
  unitOnlyFlags: string[],
): string[] {
  if (!script.startsWith(VITEST_RUN_PREFIX)) {
    throw new Error(`${workspacePath}: test script does not start with "${VITEST_RUN_PREFIX}"`);
  }
  const flags = script
    .slice(VITEST_RUN_PREFIX.length)
    .split(" ")
    .filter((flag) => flag !== "" && !COVERAGE_FLAG.test(flag));
  if (plan.kind !== "changed") return ["run", ...flags, ...unitOnlyFlags];
  const prefix = `${workspacePath}/`;
  const own = paths.filter((path) => path.startsWith(prefix));
  return [
    "related",
    "--run",
    ...flags,
    ...unitOnlyFlags,
    ...own.map((path) => path.slice(prefix.length)),
  ];
}

const paths = stagedFiles().filter((path) => !isCiPipelineInput(path));
const relatedPaths = [...paths, ...outOfProcessTests(paths)];
const workspaces = await loadWorkspaces();
const planned = planDiff(paths, workspaces, await testTasks(workspaces));

const selected = workspaces.flatMap((workspace) => {
  const plan = planned.kind === "full" ? planned : planned.plans.get(workspace.name);
  if (plan === undefined) throw new Error(`no plan for ${workspace.name}`);
  const script = workspace.testScript;
  return plan.kind === "skipped" || !isVitestScript(script) ? [] : [{ workspace, plan, script }];
});
const unitOnlyFlagsByWorkspace = new Map(
  await Promise.all(
    selected.map(
      async ({ workspace }) =>
        [workspace.name, await listUnitOnlyFlags(join(ROOT, workspace.path))] as const,
    ),
  ),
);

let ran = 0;
let failed = 0;
for (const { workspace, plan, script } of selected) {
  const unitOnlyFlags = unitOnlyFlagsByWorkspace.get(workspace.name);
  if (unitOnlyFlags === undefined) {
    console.log(`${workspace.name} (${label(plan)}): no unit tests`);
    continue;
  }
  const vitest = vitestArgs(workspace.path, script, plan, relatedPaths, unitOnlyFlags);
  console.log(`${workspace.name} (${label(plan)}): vitest ${vitest.join(" ")}`);
  const child = Bun.spawn([process.execPath, "run", "vitest", ...vitest], {
    cwd: join(ROOT, workspace.path),
    stdio: ["inherit", "inherit", "inherit"],
  });
  ran += 1;
  if ((await child.exited) !== 0) failed += 1;
}

if (ran === 0) console.log("No workspace's tests are selected.");
if (failed > 0) {
  console.error(`${failed} of ${ran} workspace test runs failed.`);
  process.exitCode = 1;
}

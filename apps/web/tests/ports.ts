import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { basePorts } from "./support/port-bases";
import { webPortFromEnv, wholeNumberSchema } from "./support/port-env";

const repoRoot = fs.realpathSync(path.resolve(import.meta.dirname, "../../.."));
const portOffsetScript = path.join(repoRoot, "scripts/port-offset.sh");

const maxTcpPort = 65_535;
const maxPortOffset = maxTcpPort - Math.max(...Object.values(basePorts));
const PortOffsetSchema = wholeNumberSchema({ min: 0, max: maxPortOffset });

function portOffsetFromScript(): number {
  const result = spawnSync(portOffsetScript, [repoRoot], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });

  if (result.error !== undefined) {
    throw new Error(`Could not run ${portOffsetScript}.`, { cause: result.error });
  }

  if (result.status !== 0) {
    throw new Error(
      `${portOffsetScript} found no port offset for ${repoRoot}: run e2e through ./dx.sh, ` +
        "which exports WEB_PORT, from the main checkout or a worktree that scripts/worktree.sh " +
        "created or adopted.",
    );
  }

  const parsed = PortOffsetSchema.safeParse(result.stdout.trim());

  if (!parsed.success) {
    throw new Error(
      `${portOffsetScript} printed "${result.stdout.trim()}" for ${repoRoot}, ` +
        `not a whole number from 0 to ${maxPortOffset}.`,
    );
  }

  return parsed.data;
}

const envWebPort = webPortFromEnv({
  min: basePorts.web,
  max: basePorts.web + maxPortOffset,
});

const portOffset = envWebPort === undefined ? portOffsetFromScript() : envWebPort - basePorts.web;

export const webPort = basePorts.web + portOffset;
export const apiPort = basePorts.api + portOffset;
export const apiInspectorPort = basePorts.apiInspector + portOffset;
export const stateWorkerPort = basePorts.stateWorker + portOffset;
export const stateWorkerInspectorPort = basePorts.stateWorkerInspector + portOffset;
export const webOrigin = `http://localhost:${webPort}`;
export const apiBaseUrl = `http://localhost:${apiPort}`;

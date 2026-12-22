import { rmSync } from "node:fs";
import type { TestProject } from "vitest/node";
import { buildScratchD1Template } from "./helpers/scratch-d1.js";

export default async function setup(project: TestProject): Promise<() => void> {
  const template = await buildScratchD1Template();
  project.provide("scratchD1Template", template);

  return () => {
    rmSync(template.dir, { recursive: true, force: true });
  };
}

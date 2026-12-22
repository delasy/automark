import { rmSync } from "node:fs";
import type { TestProject } from "vitest/node";
import { buildScratchTemplate } from "./support/scratch-d1.js";

export default async function setup(project: TestProject): Promise<() => void> {
  const template = await buildScratchTemplate();
  project.provide("authScratchD1Template", template);

  return () => {
    rmSync(template.dir, { recursive: true, force: true });
  };
}

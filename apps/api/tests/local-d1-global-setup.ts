import { cpSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { TestProject } from "vitest/node";
import type { LocalD1Copies } from "./helpers/local-d1.js";

const CHECKOUT_D1_DIR = fileURLToPath(new URL("../../../.wrangler/state/v3/d1", import.meta.url));

export default function setup(project: TestProject): () => void {
  if (!existsSync(CHECKOUT_D1_DIR)) {
    throw new Error(
      `No local D1 at ${CHECKOUT_D1_DIR}: run db:migrate:dev and db:seed in @automark/db first`,
    );
  }

  const root = mkdtempSync(path.join(tmpdir(), "automark-api-d1-"));
  const copies: LocalD1Copies = { root, template: path.join(root, "template") };
  cpSync(CHECKOUT_D1_DIR, path.join(copies.template, "d1"), { recursive: true });
  project.provide("localD1", copies);

  return () => {
    rmSync(root, { recursive: true, force: true });
  };
}

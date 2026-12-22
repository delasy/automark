import { cpSync, existsSync } from "node:fs";
import path from "node:path";
import { vitestPoolId } from "./env.js";
import { localD1Copies } from "./helpers/local-d1.js";

const { root, template } = localD1Copies();
const poolCopy = path.join(root, `pool-${String(vitestPoolId())}`);

if (!existsSync(poolCopy)) {
  cpSync(template, poolCopy, { recursive: true });
}

process.env.LOCAL_D1_PERSIST_PATH = poolCopy;

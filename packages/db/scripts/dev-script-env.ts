import { fileURLToPath } from "node:url";
import { env, requireScriptUrls } from "../src/env.js";

export interface DevScriptEnv {
  appUrl: string;
  baseUrl: string;
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

export function loadDevScriptEnv(scriptName: string): DevScriptEnv {
  if (env.NODE_ENV === "production") {
    fail(`${scriptName} is dev-only tooling; refusing to run with NODE_ENV=production`);
  }

  process.loadEnvFile(fileURLToPath(new URL("../../../apps/api/.env", import.meta.url)));

  try {
    return requireScriptUrls();
  } catch (err: unknown) {
    fail(err instanceof Error ? err.message : String(err));
  }
}

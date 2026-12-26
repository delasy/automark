import { readFileSync } from "node:fs";
import * as z from "zod";

const APP_MODULE = "src/app.ts";

const LAZY_MODULES = [
  APP_MODULE,
  "src/cron.ts",
  "src/engine/consumer.ts",
  "src/engine/tools/define-tool.ts",
  "src/mcp/handler.ts",
  "src/services/index.ts",
];

const LAZY_IN_APP_MODULES = ["src/engine/tools/define-tool.ts", "src/mcp/handler.ts"];

const NEEDS_BROWSER = "@aws-sdk/xml-builder/dist-es/xml-parser.browser.js";

const EAGER_IMPORT_KINDS: ReadonlySet<string> = new Set(["import-statement", "require-call"]);

const MetafileSchema = z.object({
  inputs: z.record(
    z.string(),
    z.object({
      imports: z.array(
        z.object({ external: z.boolean().optional(), kind: z.string(), path: z.string() }),
      ),
    }),
  ),
  outputs: z.record(
    z.string(),
    z.object({
      entryPoint: z.string().optional(),
      inputs: z.record(z.string(), z.object({ bytesInOutput: z.number() })),
    }),
  ),
});

type Metafile = z.infer<typeof MetafileSchema>;

const [metafilePath] = process.argv.slice(2);

if (metafilePath === undefined) {
  throw new Error("usage: check-lazy-runtime <metafile.json>");
}

const meta: Metafile = MetafileSchema.parse(JSON.parse(readFileSync(metafilePath, "utf8")));
const bundle = Object.values(meta.outputs).find((output) => output.entryPoint !== undefined);

if (bundle?.entryPoint === undefined) {
  throw new Error(`${metafilePath} has no output with an entry point`);
}

function eagerImporters(entry: string): Map<string, string | null> {
  const importer = new Map<string, string | null>([[entry, null]]);
  const queue = [entry];

  for (let file = queue.shift(); file !== undefined; file = queue.shift()) {
    for (const edge of meta.inputs[file]?.imports ?? []) {
      if (edge.external === true || !EAGER_IMPORT_KINDS.has(edge.kind) || importer.has(edge.path)) {
        continue;
      }

      importer.set(edge.path, file);
      queue.push(edge.path);
    }
  }

  return importer;
}

function importChain(importer: Map<string, string | null>, file: string): string[] {
  const chain: string[] = [];

  for (let at: string | null | undefined = file; typeof at === "string"; at = importer.get(at)) {
    chain.unshift(at);
  }

  return chain;
}

const importer = eagerImporters(bundle.entryPoint);
const failures: string[] = [];

for (const module of LAZY_MODULES) {
  if (meta.inputs[module] === undefined) {
    failures.push(`${module} is not in the bundle; update LAZY_MODULES if it moved`);
  } else if (importer.has(module)) {
    failures.push(
      `${module} is evaluated at startup:\n    ${importChain(importer, module).join("\n -> ")}`,
    );
  }
}

const appImporter = eagerImporters(APP_MODULE);

for (const module of LAZY_IN_APP_MODULES) {
  if (appImporter.has(module)) {
    failures.push(
      `${module} is evaluated with the app:\n    ${importChain(appImporter, module).join("\n -> ")}`,
    );
  }
}

for (const file of Object.keys(bundle.inputs)) {
  if (file.endsWith(NEEDS_BROWSER)) {
    failures.push(`${file} needs a browser's DOMParser; the alias in wrangler.jsonc replaces it`);
  }
}

if (failures.length > 0) {
  throw new Error(`The api Worker's bundle is wrong:\n${failures.join("\n")}`);
}

let eagerBytes = 0;
let totalBytes = 0;

for (const [file, { bytesInOutput }] of Object.entries(bundle.inputs)) {
  totalBytes += bytesInOutput;
  eagerBytes += importer.has(file) ? bytesInOutput : 0;
}

console.log(
  `startup evaluates ${String(Math.round(eagerBytes / 1024))} of ${String(Math.round(totalBytes / 1024))} KiB; ${LAZY_MODULES.join(", ")} stay lazy`,
);

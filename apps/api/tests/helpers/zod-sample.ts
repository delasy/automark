import fc from "fast-check";
import * as z from "zod";

type JsonSchema = z.core.JSONSchema.JSONSchema;
type JsonSchemaOrBoolean = z.core.JSONSchema._JSONSchema;

const SAMPLE_RUNS = 200;
const SAMPLE_SEED = 20_261_118;
const DEFAULT_MAX_LENGTH = 24;
const DEFAULT_MAX_ITEMS = 3;
const DEFAULT_NUMBER_SPAN = 100;
const REF_PREFIX = "#/$defs/";

const WORD_CHARS = [..."abcdefghijklmnopqrstuvwxyz0123456789"];

const FORMATS: Record<string, fc.Arbitrary<string>> = {
  uuid: fc.uuid(),
  email: fc.constant("guest@example.com"),
  uri: fc.constant("https://example.com/"),
  url: fc.constant("https://example.com/"),
  "date-time": fc
    .date({ min: new Date("2026-01-01T00:00:00.000Z"), max: new Date("2030-01-01T00:00:00.000Z") })
    .map((date) => date.toISOString()),
  date: fc.constant("2026-11-18"),
};

function typeOf(node: JsonSchema): string | undefined {
  const { type } = node;

  return Array.isArray(type) ? type.find((candidate) => candidate !== "null") : type;
}

function stringArbitrary(node: JsonSchema): fc.Arbitrary<string> {
  const format = node.format === undefined ? undefined : FORMATS[node.format];

  if (format !== undefined) {
    return format;
  }

  const minLength = node.minLength ?? 1;
  const maxLength = node.maxLength ?? Math.max(minLength, DEFAULT_MAX_LENGTH);

  if (node.pattern !== undefined) {
    return fc.stringMatching(new RegExp(node.pattern), { size: "xsmall" });
  }

  return fc.string({ unit: fc.constantFrom(...WORD_CHARS), minLength, maxLength });
}

function numberArbitrary(node: JsonSchema): fc.Arbitrary<number> {
  const exclusiveMin = typeof node.exclusiveMinimum === "number" ? node.exclusiveMinimum + 1 : null;
  const exclusiveMax = typeof node.exclusiveMaximum === "number" ? node.exclusiveMaximum - 1 : null;
  const min = Math.ceil(node.minimum ?? exclusiveMin ?? 0);
  const max = Math.floor(node.maximum ?? exclusiveMax ?? min + DEFAULT_NUMBER_SPAN);

  return fc.integer({ min, max });
}

function objectArbitrary(node: JsonSchema, root: JsonSchema): fc.Arbitrary<unknown> {
  const properties = node.properties ?? {};
  const shape = Object.fromEntries(
    Object.entries(properties).map(([key, child]) => [key, arbitraryFor(child, root)]),
  );

  return fc.record(shape, { requiredKeys: node.required ?? [] });
}

function arrayArbitrary(node: JsonSchema, root: JsonSchema): fc.Arbitrary<unknown> {
  if (node.prefixItems !== undefined) {
    return fc.tuple(...node.prefixItems.map((child) => arbitraryFor(child, root)));
  }

  const items = Array.isArray(node.items) ? node.items[0] : node.items;
  const minLength = node.minItems ?? 0;
  const maxLength = node.maxItems ?? Math.max(minLength, DEFAULT_MAX_ITEMS);

  return fc.array(items === undefined ? fc.constant(null) : arbitraryFor(items, root), {
    minLength,
    maxLength,
  });
}

function definition(ref: string, root: JsonSchema): JsonSchemaOrBoolean {
  const found = ref.startsWith(REF_PREFIX) ? root.$defs?.[ref.slice(REF_PREFIX.length)] : undefined;

  if (found === undefined) {
    throw new Error(`zod-sample: unresolved $ref ${ref}`);
  }

  return found;
}

function arbitraryFor(node: JsonSchemaOrBoolean, root: JsonSchema): fc.Arbitrary<unknown> {
  if (typeof node === "boolean") {
    return fc.constant(null);
  }

  if (node.$ref !== undefined) {
    return arbitraryFor(definition(node.$ref, root), root);
  }

  if (node.const !== undefined) {
    return fc.constant(node.const);
  }

  if (node.enum !== undefined) {
    return fc.constantFrom(...node.enum);
  }

  const branches = node.anyOf ?? node.oneOf;

  if (branches !== undefined) {
    return fc.oneof(...branches.map((branch) => arbitraryFor(branch, root)));
  }

  if (node.allOf !== undefined) {
    return arbitraryFor(Object.assign({}, ...node.allOf), root);
  }

  switch (typeOf(node)) {
    case "string":
      return stringArbitrary(node);
    case "integer":
    case "number":
      return numberArbitrary(node);
    case "boolean":
      return fc.boolean();
    case "null":
      return fc.constant(null);
    case "array":
      return arrayArbitrary(node, root);
    default:
      return objectArbitrary(node, root);
  }
}

export function sampleAccepted(schema: z.ZodType): unknown {
  for (const io of ["input", "output"] as const) {
    const root = z.toJSONSchema(schema, { io, unrepresentable: "any" });
    const draws = fc.sample(arbitraryFor(root, root), { numRuns: SAMPLE_RUNS, seed: SAMPLE_SEED });
    const accepted = draws.find((value) => schema.safeParse(value).success);

    if (accepted !== undefined) {
      return accepted;
    }
  }

  return undefined;
}

export function isUuidSchema(schema: z.ZodType): boolean {
  const node = z.toJSONSchema(schema, { io: "input", unrepresentable: "any" });

  return node.format === "uuid";
}

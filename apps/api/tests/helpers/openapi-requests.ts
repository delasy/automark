import { randomUUID } from "node:crypto";
import * as z from "zod";
import type { app } from "../../src/app.js";
import { isUuidSchema, sampleAccepted } from "./zod-sample.js";

type App = typeof app;

export type OpenApiRoute = Extract<
  App["openAPIRegistry"]["definitions"][number],
  { type: "route" }
>["route"];

export interface RouteRequest {
  readonly params: Readonly<Record<string, unknown>>;
  readonly query: Readonly<Record<string, unknown>>;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: unknown;
  readonly takesBody: boolean;
  readonly uuidParams: readonly string[];
}

export interface ServedRoute {
  readonly method: string;
  readonly path: string;
  readonly request: RouteRequest;
}

export interface RequestOverride {
  readonly body?: unknown;
  readonly query?: Readonly<Record<string, unknown>>;
  readonly headers?: Readonly<Record<string, string>>;
}

type PathParams = Readonly<Record<string, string>>;

const OPENAPI_PATH_PARAM = /\{(\w+)\}/g;

export function routeKey(method: string, template: string): string {
  return `${method.toUpperCase()} ${template}`;
}

export function documentedRoutes({ openAPIRegistry }: App): ReadonlyMap<string, OpenApiRoute> {
  return new Map(
    openAPIRegistry.definitions.flatMap((definition) =>
      definition.type === "route"
        ? [[routeKey(definition.route.method, definition.route.path), definition.route] as const]
        : [],
    ),
  );
}

function sampleObject(schema: z.ZodType | undefined): Record<string, unknown> {
  if (schema === undefined) {
    return {};
  }

  return z.record(z.string(), z.unknown()).parse(sampleAccepted(schema) ?? {});
}

function uuidParamsOf(schema: z.ZodType | undefined): string[] {
  if (!(schema instanceof z.ZodObject)) {
    return [];
  }

  return Object.entries(schema.shape).flatMap(([name, child]) =>
    child instanceof z.ZodType && isUuidSchema(child) ? [name] : [],
  );
}

function jsonBodySchema(definition: OpenApiRoute | undefined): z.ZodType | undefined {
  const schema = definition?.request?.body?.content["application/json"]?.schema;

  return schema instanceof z.ZodType ? schema : undefined;
}

export function requestFor(
  definition: OpenApiRoute | undefined,
  override: RequestOverride = {},
): RouteRequest {
  const bodySchema = jsonBodySchema(definition);

  return {
    params: sampleObject(definition?.request?.params),
    query: override.query ?? sampleObject(definition?.request?.query),
    headers: override.headers ?? {},
    body: override.body ?? (bodySchema === undefined ? undefined : sampleAccepted(bodySchema)),
    takesBody: bodySchema !== undefined,
    uuidParams: uuidParamsOf(definition?.request?.params),
  };
}

export function urlFor({ path, request }: ServedRoute, override: PathParams = {}): string {
  const filled = path.replace(OPENAPI_PATH_PARAM, (_, name: string) =>
    encodeURIComponent(String(override[name] ?? request.params[name] ?? randomUUID())),
  );
  const query = new URLSearchParams(
    Object.entries(request.query).map(([name, value]) => [name, String(value)]),
  ).toString();

  return query === "" ? filled : `${filled}?${query}`;
}

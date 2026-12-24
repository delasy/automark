import { errors, httpStatus } from "@huglead/shared/constants";
import { ErrorResponseSchema } from "@huglead/shared/dtos";
import { readJsonBodyOrNull } from "@huglead/shared/utils";
import type { SetPasswordBody } from "@huglead/shared/validators";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as z from "zod";
import { settleBackgroundWork } from "../helpers/cloudflare-workers.js";
import { isUuidSchema, sampleAccepted } from "../helpers/zod-sample.js";

const { app } = await import("../../src/app.js");
const { prisma } = await import("@huglead/db");

const PASSWORD = "Session-access-1!";
const NOT_A_UUID = "not-a-uuid";
const HONO_PATH_PARAM = /:(\w+)(\{[^}]*\})?/g;
const OPENAPI_PATH_PARAM = /\{(\w+)\}/g;

const SignUpResponseSchema = z.object({ user: z.object({ id: z.string() }) });

interface TableRow {
  readonly name: string;
}

interface RouteRequest {
  readonly params: Readonly<Record<string, unknown>>;
  readonly query: Readonly<Record<string, unknown>>;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: unknown;
  readonly takesBody: boolean;
  readonly uuidParams: readonly string[];
}

interface ServedRoute {
  readonly method: string;
  readonly path: string;
  readonly request: RouteRequest;
}

const GUEST_ROUTES: Readonly<Record<string, string>> = {
  "GET /api/health": "the liveness probe",
  "GET /api/ping": "the web's connection probe, which proves only that the api answers",
  "GET /api/ready": "the readiness probe",
  "GET /api/plans": "the public pricing page lists the plans",
  "POST /api/login-method": "the sign-in form asks which method an email signs in with",
  "GET /api/invites/{token}": "an invitee opens the invite before signing in; the token is the key",
  "GET /api/email/unsubscribe/{userId}":
    "the daily email links to it with the owner's token; the token is the key",
  "POST /api/email/unsubscribe/{userId}":
    "the page's button and a mail client's one-click request send it; the token is the key",
  "POST /api/webhooks/context-dev/{queryId}":
    "the vendor calls it with the query's token, so the token is checked, not a session",
  "POST /api/webhooks/paddle":
    "the provider signs the delivery, so the signature is checked, not a session",
};

interface RequestOverride {
  readonly body?: unknown;
  readonly query?: Readonly<Record<string, unknown>>;
  readonly headers?: Readonly<Record<string, string>>;
}

const setPassword: SetPasswordBody = { newPassword: PASSWORD, confirmPassword: PASSWORD };

const REQUEST_OVERRIDES: Readonly<Record<string, RequestOverride>> = {
  "POST /api/account/password/set": { body: setPassword },
};

function routeKey(method: string, template: string): string {
  return `${method.toUpperCase()} ${template}`;
}

function templateOf(honoPath: string): string {
  return honoPath.replace(HONO_PATH_PARAM, (_, name: string) => `{${name}}`);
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

type OpenApiRoute = Extract<
  (typeof app.openAPIRegistry.definitions)[number],
  { type: "route" }
>["route"];

const documented = new Map(
  app.openAPIRegistry.definitions.flatMap((definition) =>
    definition.type === "route"
      ? [[routeKey(definition.route.method, definition.route.path), definition.route] as const]
      : [],
  ),
);

function requestFor(key: string, definition: OpenApiRoute | undefined): RouteRequest {
  const bodySchema = jsonBodySchema(definition);
  const override = REQUEST_OVERRIDES[key] ?? {};

  return {
    params: sampleObject(definition?.request?.params),
    query: override.query ?? sampleObject(definition?.request?.query),
    headers: override.headers ?? {},
    body: override.body ?? (bodySchema === undefined ? undefined : sampleAccepted(bodySchema)),
    takesBody: bodySchema !== undefined,
    uuidParams: uuidParamsOf(definition?.request?.params),
  };
}

const servedRoutes: readonly ServedRoute[] = [
  ...new Map(
    app.routes
      .filter(
        (route) =>
          route.method !== "ALL" &&
          route.path.startsWith("/api/") &&
          !route.path.startsWith("/api/auth/") &&
          !route.path.includes("*"),
      )
      .map((route) => {
        const path = templateOf(route.path);
        const key = routeKey(route.method, path);

        return [
          key,
          { method: route.method, path, request: requestFor(key, documented.get(key)) },
        ] as const;
      }),
  ).values(),
];

function isGuestRoute(route: ServedRoute): boolean {
  return GUEST_ROUTES[routeKey(route.method, route.path)] !== undefined;
}

const servedKeys = new Set(servedRoutes.map((route) => routeKey(route.method, route.path)));
const sessionRoutes = servedRoutes.filter((route) => !isGuestRoute(route));
const guestRoutes = servedRoutes.flatMap((route) => {
  const reason = GUEST_ROUTES[routeKey(route.method, route.path)];

  return reason === undefined ? [] : [[route.method, route.path, reason, route] as const];
});
const uuidParamCases = servedRoutes.flatMap((route) =>
  route.request.uuidParams.map((param) => [route.method, route.path, param, route] as const),
);
const fixtureRoutes = servedRoutes.filter((route) => route.path.startsWith("/api/e2e/"));

let userId: string;
let cookie: string;
let tableNames: readonly string[] = [];

function urlFor(route: ServedRoute, override: Readonly<Record<string, string>> = {}): string {
  const { params } = route.request;
  const path = route.path.replace(OPENAPI_PATH_PARAM, (_, name: string) =>
    encodeURIComponent(String(override[name] ?? params[name] ?? randomUUID())),
  );
  const query = new URLSearchParams(
    Object.entries(route.request.query).map(([name, value]) => [name, String(value)]),
  ).toString();

  return query === "" ? path : `${path}?${query}`;
}

async function send(
  route: ServedRoute,
  headers: Readonly<Record<string, string>>,
  override: Readonly<Record<string, string>> = {},
): Promise<Response> {
  const { body } = route.request;

  return app.request(urlFor(route, override), {
    method: route.method,
    headers: { "content-type": "application/json", ...route.request.headers, ...headers },
    ...(body === undefined || route.method === "GET" ? {} : { body: JSON.stringify(body) }),
  });
}

async function isSessionRefusal(res: Response): Promise<boolean> {
  if (res.status !== httpStatus.UNAUTHORIZED) {
    return false;
  }

  const body = ErrorResponseSchema.safeParse(await readJsonBodyOrNull(res));

  return body.success && body.data.message === errors.UNAUTHORIZED;
}

async function rowCounts(): Promise<unknown> {
  const columns = tableNames.map((name) => `(SELECT COUNT(*) FROM "${name}") AS "${name}"`);

  return prisma.$queryRawUnsafe(`SELECT ${columns.join(", ")}`);
}

async function errorMessage(res: Response): Promise<string> {
  return ErrorResponseSchema.parse(await res.json()).message;
}

beforeAll(async () => {
  const email = `api-session-access-${randomUUID()}@example.com`;
  const signUp = await app.request("/api/auth/sign-up/email", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, name: "Session Access", password: PASSWORD }),
  });
  expect(signUp.status).toBe(httpStatus.OK);
  userId = SignUpResponseSchema.parse(await signUp.json()).user.id;
  cookie = signUp.headers
    .getSetCookie()
    .map((entry) => entry.split(";")[0])
    .join("; ");

  const tables = await prisma.$queryRawUnsafe<TableRow[]>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name",
  );
  tableNames = tables.map((table) => table.name);
});

afterAll(async () => {
  await settleBackgroundWork();
  await prisma.user.deleteMany({ where: { id: userId } });
  await prisma.$disconnect();
});

describe("/api routes without a session (integration)", () => {
  it("draws a body its schema accepts for every /api route that takes one", () => {
    const missing = servedRoutes.filter(
      (route) => route.request.takesBody && route.request.body === undefined,
    );

    expect(missing.map((route) => routeKey(route.method, route.path))).toEqual([]);
  });

  it("lists only served routes as open to guests", () => {
    expect(Object.keys(GUEST_ROUTES).filter((key) => !servedKeys.has(key))).toEqual([]);
  });

  it.each(sessionRoutes.map((route) => [route.method, route.path, route] as const))(
    "refuses a guest's %s %s with 401 UNAUTHORIZED, writing nothing",
    async (_method, _path, route) => {
      const before = await rowCounts();

      const res = await send(route, {});

      expect(res.status).toBe(httpStatus.UNAUTHORIZED);
      expect(await errorMessage(res)).toBe(errors.UNAUTHORIZED);
      await settleBackgroundWork();
      expect(await rowCounts()).toEqual(before);
    },
  );

  it.each(guestRoutes)(
    "answers a guest's %s %s without the session refusal: %s",
    async (_method, _path, _reason, route) => {
      const res = await send(route, {});

      expect(res.status).toBeLessThan(httpStatus.INTERNAL_SERVER_ERROR);
      expect(await isSessionRefusal(res)).toBe(false);
      await settleBackgroundWork();
    },
  );
});

describe("/api path ids that aren't UUIDs (integration)", () => {
  it.each(uuidParamCases)(
    "answers a signed-in %s %s with a non-UUID %s with 400 INVALID_DATA",
    async (_method, _path, param, route) => {
      const res = await send(route, { cookie }, { [param]: NOT_A_UUID });

      expect(res.status).toBe(httpStatus.BAD_REQUEST);
      expect(await errorMessage(res)).toBe(errors.INVALID_DATA);
    },
  );
});

describe("/api/e2e fixture routes without the fixture header (integration)", () => {
  it.each(fixtureRoutes.map((route) => [route.method, route.path, route] as const))(
    "refuses a signed-in %s %s with 403 FORBIDDEN, writing nothing",
    async (_method, _path, route) => {
      const before = await rowCounts();

      const res = await send(route, { cookie });

      expect(res.status).toBe(httpStatus.FORBIDDEN);
      expect(await errorMessage(res)).toBe(errors.FORBIDDEN);
      expect(await rowCounts()).toEqual(before);
    },
  );
});

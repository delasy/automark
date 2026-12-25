import { time } from "@huglead/shared/constants";
import type { Instrumentation } from "next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";

type RequestErrorArgs = Parameters<Instrumentation.onRequestError>;

interface WaitUntilContext {
  waitUntil: (promise: Promise<unknown>) => void;
}

interface WorkerRequest {
  ctx: WaitUntilContext | null;
}

const { worker } = vi.hoisted(() => {
  vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.huglead.test");
  vi.stubEnv("NEXT_PUBLIC_APP_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://huglead.test");
  vi.stubEnv("NEXT_PUBLIC_CDN_URL", "https://cdn.huglead.test");
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "phc_test");
  vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "turnstile-site-key");

  const request: WorkerRequest = { ctx: null };

  return { worker: request };
});

vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: () => {
    if (worker.ctx === null) {
      throw new Error("getCloudflareContext called outside the Workers runtime");
    }

    return { ctx: worker.ctx };
  },
}));

const { onRequestError, register } = await import("../../src/instrumentation");
const { reportError } = await import("../../src/lib/error-reporting");

const EU_INGEST = "https://eu.i.posthog.com/i/v0/e/";

const INVITE_REQUEST: RequestErrorArgs[1] = {
  headers: {},
  method: "GET",
  path: "/invite/tok_secret123?next=%2Forganization",
};

const INVITE_RENDER: RequestErrorArgs[2] = {
  revalidateReason: undefined,
  routePath: "/invite/[token]",
  routeType: "render",
  routerKind: "App Router",
};

const reportSchema = z.object({
  event: z.string(),
  properties: z.looseObject({
    $exception_list: z.array(
      z.object({
        mechanism: z.object({ handled: z.boolean() }),
        stacktrace: z.object({ frames: z.array(z.object({ platform: z.string() })) }),
        type: z.string(),
        value: z.string(),
      }),
    ),
    service: z.string(),
  }),
});

const sendReport = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();

function onlySent(): { body: string; url: string } {
  expect(sendReport).toHaveBeenCalledOnce();
  const [call] = sendReport.mock.calls;

  if (call === undefined) {
    throw new Error("nothing was reported");
  }

  const [url, init] = call;

  return { body: z.string().parse(init.body), url };
}

async function reportRouteError(err: unknown): Promise<void> {
  await onRequestError(err, INVITE_REQUEST, INVITE_RENDER);
}

async function settle(): Promise<void> {
  await new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

function heldSends(): Array<Promise<unknown>> {
  const held: Array<Promise<unknown>> = [];

  worker.ctx = {
    waitUntil: (promise) => {
      held.push(promise);
    },
  };

  return held;
}

beforeEach(() => {
  worker.ctx = null;
  sendReport.mockReset();
  sendReport.mockResolvedValue(new Response(null));
  vi.stubGlobal("fetch", sendReport);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("onRequestError", () => {
  it("reports to PostHog's EU ingest as an unhandled node exception, without the path", async () => {
    const err = Object.assign(new Error("render failed"), { digest: "2817" });

    await onRequestError(err, INVITE_REQUEST, INVITE_RENDER);

    const { body, url } = onlySent();
    const report = reportSchema.parse(JSON.parse(body));
    expect(url).toBe(EU_INGEST);
    expect(report.event).toBe("$exception");
    expect(report.properties).toMatchObject({
      digest: "2817",
      method: "GET",
      routePath: "/invite/[token]",
      routeType: "render",
      service: "web",
    });
    expect(report.properties.$exception_list[0]).toMatchObject({
      mechanism: { handled: false },
      type: "Error",
      value: "render failed",
    });
    expect(report.properties.$exception_list[0]?.stacktrace.frames[0]?.platform).toBe(
      "node:javascript",
    );
    expect(report.properties).not.toHaveProperty("path");
    expect(body).not.toContain("tok_secret123");
  });

  it("hands the send to the Worker's waitUntil and returns before PostHog answers", async () => {
    const held = heldSends();
    const answer = Promise.withResolvers<Response>();
    sendReport.mockReturnValue(answer.promise);
    let returned = false;

    void reportRouteError(new Error("route failed")).then(() => {
      returned = true;
    });
    await settle();

    expect(returned).toBe(true);
    expect(held).toHaveLength(1);
    answer.resolve(new Response(null));
    await expect(held[0]).resolves.toBeUndefined();
  });

  it("waits at most a second for PostHog where no Worker request holds the send", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    sendReport.mockReturnValue(Promise.withResolvers<Response>().promise);
    let returned = false;

    const handled = reportRouteError(new Error("route failed"));
    void handled.then(() => {
      returned = true;
    });
    await vi.advanceTimersByTimeAsync(time.ONE_SECOND - 1);
    expect(returned).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await expect(handled).resolves.toBeUndefined();
  });
});

describe("register", () => {
  it("starts the server reporter, sending to the EU ingest within the Worker's waitUntil", async () => {
    const held = heldSends();

    register();
    reportError(new Error("organization guard failed"), {
      extra: { phase: "organization_route_guard" },
    });

    expect(held).toHaveLength(1);
    await held[0];
    const { body, url } = onlySent();
    expect(url).toBe(EU_INGEST);
    expect(JSON.parse(body)).toMatchObject({ properties: { phase: "organization_route_guard" } });
  });
});

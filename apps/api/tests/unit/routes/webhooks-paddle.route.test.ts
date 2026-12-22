import { httpStatus } from "@automark/shared/constants";
import { OpenAPIHono } from "@hono/zod-openapi";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockDeep } from "vitest-mock-extended";
import type { AppEnv } from "../../../src/lib/factory.js";
import { registerPaddleWebhookRoute } from "../../../src/routes/webhooks-paddle.route.js";
import type { PaddleWebhookService } from "../../../src/services/paddle-webhook.service.js";

function makeDeps() {
  return { paddleWebhookService: mockDeep<PaddleWebhookService>() };
}

function makeApp(deps: ReturnType<typeof makeDeps>) {
  const app = new OpenAPIHono<AppEnv>();
  registerPaddleWebhookRoute(app, { paddleWebhookService: deps.paddleWebhookService });
  return app;
}

async function post(
  app: ReturnType<typeof makeApp>,
  body: string,
  headers: Record<string, string> = {},
): Promise<Response> {
  return app.request("/api/webhooks/paddle", {
    method: "POST",
    body,
    headers: { "content-type": "application/json", ...headers },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("POST /api/webhooks/paddle", () => {
  it("returns 401 without verifying when the webhook is not configured", async () => {
    const deps = makeDeps();
    deps.paddleWebhookService.isConfigured.mockReturnValue(false);

    const res = await post(makeApp(deps), JSON.stringify({ event_type: "x" }));

    expect(res.status).toBe(httpStatus.UNAUTHORIZED);
    expect(await res.json()).toEqual({ success: false });
    expect(deps.paddleWebhookService.verify).not.toHaveBeenCalled();
  });

  it("returns 401 when the signature fails verification", async () => {
    const deps = makeDeps();
    deps.paddleWebhookService.isConfigured.mockReturnValue(true);
    deps.paddleWebhookService.verify.mockResolvedValueOnce(null);

    const body = JSON.stringify({ event_type: "transaction.completed" });
    const res = await post(makeApp(deps), body, { "paddle-signature": "ts=1;h1=bad" });

    expect(res.status).toBe(httpStatus.UNAUTHORIZED);
    expect(deps.paddleWebhookService.verify).toHaveBeenCalledWith(body, "ts=1;h1=bad");
    expect(deps.paddleWebhookService.dispatch).not.toHaveBeenCalled();
  });
});

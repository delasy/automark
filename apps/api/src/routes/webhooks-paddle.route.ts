import { httpStatus, time } from "@automark/shared/constants";
import type { OpenAPIHono } from "@hono/zod-openapi";
import type { AppEnv } from "../lib/factory.js";
import { addRequestLineFields } from "../lib/request-timing.js";
import { ipLimiter } from "../middlewares/limiter.middleware.js";
import type { PaddleWebhookService } from "../services/paddle-webhook.service.js";

export interface PaddleWebhookDeps {
  paddleWebhookService: PaddleWebhookService;
}

export function registerPaddleWebhookRoute(
  app: OpenAPIHono<AppEnv>,
  deps: PaddleWebhookDeps,
): void {
  app.post(
    "/api/webhooks/paddle",
    ipLimiter(time.ONE_MINUTE, 60, { failClosed: true }),
    async (c) => {
      if (!deps.paddleWebhookService.isConfigured()) {
        return c.json({ success: false }, httpStatus.UNAUTHORIZED);
      }

      const signature = c.req.header("paddle-signature");
      const rawBody = await c.req.text();

      const event = await deps.paddleWebhookService.verify(rawBody, signature);

      if (event === null) {
        return c.json({ success: false }, httpStatus.UNAUTHORIZED);
      }

      addRequestLineFields({ paddleEventId: event.eventId, paddleEventType: event.eventType });

      try {
        await deps.paddleWebhookService.dispatch(event);
      } catch {
        return c.json({ success: false }, httpStatus.INTERNAL_SERVER_ERROR);
      }

      return c.json({ success: true }, httpStatus.OK);
    },
  );
}

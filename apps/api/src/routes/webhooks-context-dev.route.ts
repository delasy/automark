import type { OpenAPIHono } from "@hono/zod-openapi";
import { httpStatus, time } from "@huglead/shared/constants";
import * as z from "zod";
import { enqueue } from "../engine/enqueue.js";
import { isContextDevToken } from "../engine/vendors/context-dev-webhook.js";
import { requireJsonBody } from "../lib/context.js";
import type { AppEnv } from "../lib/factory.js";
import { ipLimiter } from "../middlewares/limiter.middleware.js";

const RUN_COMPLETED = "run.completed";
const SCHEDULED_RUN = "scheduled";

const EventSchema = z.union([
  z.object({
    event: z.literal(RUN_COMPLETED),
    data: z.object({ run: z.object({ id: z.string().min(1), run_type: z.string() }) }),
  }),
  z.object({ event: z.string().refine((event) => event !== RUN_COMPLETED) }),
]);

export function registerContextDevWebhookRoute(app: OpenAPIHono<AppEnv>): void {
  app.post(
    "/api/webhooks/context-dev/:queryId",
    ipLimiter(time.ONE_MINUTE, 60, { failClosed: true }),
    async (c) => {
      const queryId = c.req.param("queryId");

      if (!isContextDevToken(queryId, c.req.query("token"))) {
        return c.json({ success: false }, httpStatus.UNAUTHORIZED);
      }

      const event = await requireJsonBody(c, EventSchema);

      if ("data" in event && event.data.run.run_type === SCHEDULED_RUN) {
        await enqueue({ type: "query.collect", queryId, externalRunId: event.data.run.id });
      }

      return c.json({ success: true }, httpStatus.OK);
    },
  );
}

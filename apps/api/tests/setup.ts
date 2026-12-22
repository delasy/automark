import "dotenv/config";
import { afterAll, afterEach } from "vitest";
import { failOnRefusedRequests, installOutboundGuard } from "./helpers/outbound-guard.js";

process.env.E2E = "true";
process.env.NODE_ENV = process.env.NODE_ENV ?? "test";
process.env.APP_ENV = "production";
process.env.POSTHOG_KEY = "";
process.env.PADDLE_TEAM_PLAN_PRODUCT_ID = "";

installOutboundGuard();
afterEach(failOnRefusedRequests);
afterAll(failOnRefusedRequests);

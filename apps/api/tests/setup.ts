import "dotenv/config";
import { afterAll, afterEach } from "vitest";
import { failOnRefusedRequests, installOutboundGuard } from "./helpers/outbound-guard.js";

process.env.E2E = "true";
process.env.NODE_ENV = process.env.NODE_ENV ?? "test";
process.env.APP_ENV = "production";
process.env.MCP_BASE_URL = "";
process.env.POSTHOG_KEY = "";
process.env.PADDLE_ORGANIZATION_PLAN_PRODUCT_ID = "";
process.env.PADDLE_TEAM_PLAN_PRODUCT_ID = "";
process.env.APIFY_TOKEN = "";
process.env.CONTEXT_DEV_API_KEY = "";
process.env.OPENROUTER_API_KEY = "";
process.env.SOCIALDATA_API_KEY = "";
process.env.TREG_TOKEN = "";
process.env.WEBHOOK_SECRET = "";

installOutboundGuard();
afterEach(failOnRefusedRequests);
afterAll(failOnRefusedRequests);

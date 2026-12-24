import { OpenAPIHono } from "@hono/zod-openapi";
import { time } from "@huglead/shared/constants";
import { bodyLimit } from "hono/body-limit";
import { except } from "hono/combine";
import { cors } from "hono/cors";
import { requestId } from "hono/request-id";
import { secureHeaders } from "hono/secure-headers";
import { httpRequest } from "./constants/http-request.constant.js";
import { magicLink } from "./constants/magic-link.constant.js";
import { oauthServer } from "./constants/oauth-server.constant.js";
import { env } from "./env.js";
import { auth } from "./lib/auth.js";
import { requireUser } from "./lib/context.js";
import { makeCorsOriginCheck } from "./lib/cors.js";
import { applyErrorHandler } from "./lib/error-handler.js";
import { factory, type AppEnv } from "./lib/factory.js";
import { once } from "./lib/once.js";
import { getPlanPricesOrE2eFixture } from "./lib/payments/paddle-price-catalog.js";
import { validationDefaultHook } from "./lib/validation-hook.js";
import { authLimiter, ipLimiter, userLimiter } from "./middlewares/limiter.middleware.js";
import { requireMcpToken } from "./middlewares/mcp-token.middleware.js";
import { requestLog } from "./middlewares/request-log.middleware.js";
import { attachSession } from "./middlewares/session.middleware.js";
import { registerAccountE2eRoutes } from "./routes/account-e2e.route.js";
import { registerEmailE2eRoutes } from "./routes/email-e2e.route.js";
import { registerEmailUnsubscribeRoutes } from "./routes/email-unsubscribe.route.js";
import {
  accountGoogleDisconnectRoute,
  accountPasswordSetRoute,
  avatarConfirmRoute,
  avatarDeleteRoute,
  avatarPresignRoute,
  healthHandler,
  healthRoute,
  invitesAcceptHandler,
  invitesAcceptRoute,
  invitesPreviewHandler,
  invitesPreviewRoute,
  loginMethodRoute,
  makeAccountGoogleDisconnectHandler,
  makeAccountPasswordSetHandler,
  makeAvatarConfirmHandler,
  makeAvatarDeleteHandler,
  makeAvatarPresignHandler,
  makeLoginMethodHandler,
  makeTeamBillingAddressUpdateHandler,
  makeTeamBillingGetHandler,
  makeTeamPlanCancelHandler,
  makeTeamPlanChangeHandler,
  makeTeamPlanCheckoutHandler,
  makeTeamPlanGetHandler,
  makeTeamPlanIntervalChangeHandler,
  makeTeamPlanOnboardingSelectHandler,
  makeTeamPlanPaymentMethodHandler,
  makeTeamPlanPendingCancelHandler,
  pingHandler,
  pingRoute,
  plansListHandler,
  plansListRoute,
  readyHandler,
  readyRoute,
  teamBillingAddressUpdateRoute,
  teamBillingGetRoute,
  teamInvitesCreateHandler,
  teamInvitesCreateRoute,
  teamInvitesResendHandler,
  teamInvitesResendRoute,
  teamInvitesRevokeHandler,
  teamInvitesRevokeRoute,
  teamMembersListHandler,
  teamMembersListRoute,
  teamMembersRemoveHandler,
  teamMembersRemoveRoute,
  teamMembersUpdateHandler,
  teamMembersUpdateRoute,
  teamPlanCancelRoute,
  teamPlanChangeRoute,
  teamPlanCheckoutRoute,
  teamPlanGetRoute,
  teamPlanIntervalChangeRoute,
  teamPlanOnboardingSelectRoute,
  teamPlanPaymentMethodRoute,
  teamPlanPendingCancelRoute,
  teamsCreateHandler,
  teamsCreateRoute,
  teamsDeleteHandler,
  teamsDeleteRoute,
  teamsLastHandler,
  teamsLastRoute,
  teamsLeaveHandler,
  teamsLeaveRoute,
  teamsListHandler,
  teamsListRoute,
  teamsMarkSeenHandler,
  teamsMarkSeenRoute,
  teamsMembershipHandler,
  teamsMembershipRoute,
  teamsSlugAvailableHandler,
  teamsSlugAvailableRoute,
  teamsUpdateHandler,
  teamsUpdateRoute,
} from "./routes/index.js";
import { registerInviteTokenE2eRoute } from "./routes/invite-token-e2e.route.js";
import {
  onboardingTeamSuggestionHandler,
  onboardingTeamSuggestionRoute,
} from "./routes/onboarding-team-suggestion.route.js";
import { registerTeamAccessE2eRoute } from "./routes/team-access-e2e.route.js";
import { registerContextDevWebhookRoute } from "./routes/webhooks-context-dev.route.js";
import { registerPaddleWebhookRoute } from "./routes/webhooks-paddle.route.js";
import { accountService } from "./services/account.service.js";
import { avatarService } from "./services/avatar.service.js";
import {
  paddleWebhookService,
  teamBillingService,
  teamPlanBillingService,
  teamPlanService,
} from "./services/index.js";

const CORS_PREFLIGHT_MAX_AGE_SECONDS = 7200;
const MACHINE_LIMIT_PER_TEN_SECONDS = 120;
const MCP_LIMIT_PER_MINUTE = 60;
const REGISTRATION_LIMIT_PER_MINUTE = 30;

const ANY_ORIGIN_PATHS = [
  ...oauthServer.MACHINE_PATHS,
  oauthServer.REGISTER_PATH,
  oauthServer.MCP_PATH,
];

const authHandler = factory.createMiddleware(async (c) => auth.handler(c.req.raw));

const loadMcp = once(async () => (await import("./mcp/handler.js")).answerMcpRequest);

const baseApp = new OpenAPIHono<AppEnv>({ defaultHook: validationDefaultHook });

baseApp.use("*", requestId());
baseApp.use("*", requestLog);
baseApp.use("*", secureHeaders());
baseApp.use(
  "*",
  except(
    ANY_ORIGIN_PATHS,
    cors({
      origin: makeCorsOriginCheck(env.CORS_ORIGIN),
      allowMethods: ["DELETE", "GET", "PATCH", "POST", "PUT", "OPTIONS"],
      exposeHeaders: [httpRequest.REQUEST_ID_HEADER],
      credentials: true,
      maxAge: CORS_PREFLIGHT_MAX_AGE_SECONDS,
    }),
  ),
);
baseApp.on(
  "ALL",
  ANY_ORIGIN_PATHS,
  cors({
    origin: "*",
    allowMethods: ["DELETE", "GET", "POST", "OPTIONS"],
    allowHeaders: [
      "Authorization",
      "Content-Type",
      "Mcp-Method",
      "Mcp-Name",
      "Mcp-Protocol-Version",
      "Mcp-Session-Id",
    ],
    exposeHeaders: [httpRequest.REQUEST_ID_HEADER, "WWW-Authenticate"],
    maxAge: CORS_PREFLIGHT_MAX_AGE_SECONDS,
  }),
);
baseApp.use("/api/*", bodyLimit({ maxSize: httpRequest.BODY_LIMIT_BYTES }));

baseApp.post(magicLink.SEND_PATH, (c) => c.notFound());
baseApp.on(
  ["GET", "POST"],
  [...oauthServer.MACHINE_PATHS],
  ipLimiter(time.TEN_SECONDS, MACHINE_LIMIT_PER_TEN_SECONDS),
  authHandler,
);
baseApp.post(
  oauthServer.REGISTER_PATH,
  ipLimiter(time.ONE_MINUTE, REGISTRATION_LIMIT_PER_MINUTE),
  authHandler,
);
baseApp.on(["GET", "POST"], "/api/auth/*", authLimiter(), authHandler);
baseApp.all(
  oauthServer.MCP_PATH,
  bodyLimit({ maxSize: httpRequest.BODY_LIMIT_BYTES }),
  requireMcpToken,
  userLimiter(time.ONE_MINUTE, MCP_LIMIT_PER_MINUTE),
  async (c) => {
    const answerMcpRequest = await loadMcp();
    return answerMcpRequest(c.req.raw, requireUser(c).id);
  },
);
baseApp.openapi(pingRoute, pingHandler);
baseApp.use("/api/*", attachSession);

registerPaddleWebhookRoute(baseApp, { paddleWebhookService });
registerContextDevWebhookRoute(baseApp);
registerEmailUnsubscribeRoutes(baseApp);
registerInviteTokenE2eRoute(baseApp);
registerEmailE2eRoutes(baseApp);
registerAccountE2eRoutes(baseApp);
registerTeamAccessE2eRoute(baseApp);

const accountDeps = { accountService };
const avatarDeps = { avatarService };
const teamBillingDeps = { teamBillingService };
const teamPlanDeps = {
  teamPlanService,
  teamPlanBillingService,
  getPlanPrices: getPlanPricesOrE2eFixture,
};

export const app = baseApp
  .openapi(healthRoute, healthHandler)
  .openapi(readyRoute, readyHandler)
  .openapi(loginMethodRoute, makeLoginMethodHandler(accountDeps))
  .openapi(accountPasswordSetRoute, makeAccountPasswordSetHandler(accountDeps))
  .openapi(accountGoogleDisconnectRoute, makeAccountGoogleDisconnectHandler(accountDeps))
  .openapi(avatarPresignRoute, makeAvatarPresignHandler(avatarDeps))
  .openapi(avatarConfirmRoute, makeAvatarConfirmHandler(avatarDeps))
  .openapi(avatarDeleteRoute, makeAvatarDeleteHandler(avatarDeps))
  .openapi(teamsListRoute, teamsListHandler)
  .openapi(teamsLastRoute, teamsLastHandler)
  .openapi(teamsSlugAvailableRoute, teamsSlugAvailableHandler)
  .openapi(teamsMembershipRoute, teamsMembershipHandler)
  .openapi(teamsCreateRoute, teamsCreateHandler)
  .openapi(teamsUpdateRoute, teamsUpdateHandler)
  .openapi(teamsDeleteRoute, teamsDeleteHandler)
  .openapi(teamsLeaveRoute, teamsLeaveHandler)
  .openapi(teamsMarkSeenRoute, teamsMarkSeenHandler)
  .openapi(teamMembersListRoute, teamMembersListHandler)
  .openapi(teamMembersUpdateRoute, teamMembersUpdateHandler)
  .openapi(teamMembersRemoveRoute, teamMembersRemoveHandler)
  .openapi(teamInvitesCreateRoute, teamInvitesCreateHandler)
  .openapi(teamInvitesResendRoute, teamInvitesResendHandler)
  .openapi(teamInvitesRevokeRoute, teamInvitesRevokeHandler)
  .openapi(teamBillingGetRoute, makeTeamBillingGetHandler(teamBillingDeps))
  .openapi(teamBillingAddressUpdateRoute, makeTeamBillingAddressUpdateHandler(teamBillingDeps))
  .openapi(teamPlanGetRoute, makeTeamPlanGetHandler(teamPlanDeps))
  .openapi(teamPlanCheckoutRoute, makeTeamPlanCheckoutHandler(teamPlanDeps))
  .openapi(teamPlanOnboardingSelectRoute, makeTeamPlanOnboardingSelectHandler(teamPlanDeps))
  .openapi(teamPlanChangeRoute, makeTeamPlanChangeHandler(teamPlanDeps))
  .openapi(teamPlanIntervalChangeRoute, makeTeamPlanIntervalChangeHandler(teamPlanDeps))
  .openapi(teamPlanCancelRoute, makeTeamPlanCancelHandler(teamPlanDeps))
  .openapi(teamPlanPendingCancelRoute, makeTeamPlanPendingCancelHandler(teamPlanDeps))
  .openapi(teamPlanPaymentMethodRoute, makeTeamPlanPaymentMethodHandler(teamPlanDeps))
  .openapi(invitesPreviewRoute, invitesPreviewHandler)
  .openapi(invitesAcceptRoute, invitesAcceptHandler)
  .openapi(plansListRoute, plansListHandler)
  .openapi(onboardingTeamSuggestionRoute, onboardingTeamSuggestionHandler);

app.get("/robots.txt", (c) => c.text("User-agent: *\nDisallow: /\n"));

applyErrorHandler(app);

export type AppType = typeof app;
